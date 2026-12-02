using System.Net.Http.Headers;
using Google.GenAI;
using Google.GenAI.Types;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 21 * 1024 * 1024);
builder.Services.AddHttpClient("supabase-auth", client => client.Timeout = TimeSpan.FromSeconds(10));
if (builder.Environment.IsDevelopment())
	builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
		// Só em desenvolvimento: aceita qualquer origem (localhost ou IP da rede local, ex.: navegador do celular).
		policy.SetIsOriginAllowed(_ => true).WithMethods("POST").AllowAnyHeader()));
var app = builder.Build();

if (app.Environment.IsDevelopment())
	app.UseCors();

// Registro de tempo e status de cada experimentação (dados de execução da API, seção 3.8 d).
app.Use(async (context, next) =>
{
	if (!context.Request.Path.StartsWithSegments("/api/try-ons"))
	{
		await next();
		return;
	}
	var started = System.Diagnostics.Stopwatch.GetTimestamp();
	await next();
	var elapsed = System.Diagnostics.Stopwatch.GetElapsedTime(started);
	context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("TryOns").LogInformation(
		"try-on status={Status} tempo_ms={ElapsedMs} tentativas={Attempts} modelo={Model} cancelado={Aborted}",
		context.Response.StatusCode, (long)elapsed.TotalMilliseconds, context.Items["tryon.attempts"] ?? 0,
		context.Items["tryon.model"] ?? "-", context.RequestAborted.IsCancellationRequested);
});

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));

app.MapPost("/api/try-ons", async (HttpRequest request, IConfiguration config, IHttpClientFactory clients, ILoggerFactory loggerFactory) =>
{
	var supabaseUrl = config["Supabase:Url"];
	var publishableKey = config["Supabase:PublishableKey"];
	if (string.IsNullOrWhiteSpace(supabaseUrl) || string.IsNullOrWhiteSpace(publishableKey))
		return Results.Problem("Autenticação Supabase não configurada.", statusCode: 503);

	var bearer = request.Headers.Authorization.ToString();
	if (!bearer.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) || bearer.Length <= 7)
		return Results.Unauthorized();

	using var authRequest = new HttpRequestMessage(HttpMethod.Get, $"{supabaseUrl.TrimEnd('/')}/auth/v1/user");
	authRequest.Headers.TryAddWithoutValidation("apikey", publishableKey);
	authRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer[7..].Trim());
	try
	{
		using var authResponse = await clients.CreateClient("supabase-auth").SendAsync(authRequest, request.HttpContext.RequestAborted);
		if (!authResponse.IsSuccessStatusCode)
			return Results.Unauthorized();
	}
	catch (HttpRequestException)
	{
		return Results.Problem("Serviço de autenticação indisponível.", statusCode: 503);
	}
	catch (TaskCanceledException) when (!request.HttpContext.RequestAborted.IsCancellationRequested)
	{
		return Results.Problem("Serviço de autenticação indisponível.", statusCode: 503);
	}

	if (!request.HasFormContentType)
		return Results.BadRequest(new { error = "Envie as fotos em multipart/form-data." });

	IFormCollection form;
	try
	{
		form = await request.ReadFormAsync();
	}
	catch (InvalidDataException)
	{
		return Results.BadRequest(new { error = "O formulário de imagens é inválido ou excede o limite permitido." });
	}
	var person = form.Files.GetFile("person");
	var garment = form.Files.GetFile("garment");
	if (person is null || garment is null)
		return Results.BadRequest(new { error = "As fotos da pessoa e da roupa são obrigatórias." });

	foreach (var photo in new[] { person, garment })
	{
		if (photo.Length == 0 || photo.Length > 7 * 1024 * 1024 ||
			photo.ContentType is not ("image/jpeg" or "image/png" or "image/webp"))
			return Results.BadRequest(new { error = "Use imagens JPEG, PNG ou WebP de até 7 MB cada." });

		var header = new byte[12];
		await using var stream = photo.OpenReadStream();
		var count = await stream.ReadAsync(header);
		var valid = photo.ContentType switch
		{
			"image/jpeg" => count >= 3 && header[0] == 0xff && header[1] == 0xd8 && header[2] == 0xff,
			"image/png" => count >= 8 && header.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
			"image/webp" => count >= 12 && header.AsSpan(0, 4).SequenceEqual("RIFF"u8) && header.AsSpan(8, 4).SequenceEqual("WEBP"u8),
			_ => false
		};
		if (!valid)
			return Results.BadRequest(new { error = "O conteúdo da foto não corresponde ao formato informado." });
	}

	var projectId = config["GoogleCloud:ProjectId"];
	if (string.IsNullOrWhiteSpace(projectId))
		return Results.Problem("Projeto Google Cloud não configurado.", statusCode: 503);

	// Tipo de peça escolhido no aplicativo (opcional); orienta qual peça deve ser substituída.
	var garmentHint = form["garmentType"].ToString() switch
	{
		"Camiseta" or "Moletom" => "an upper-body top (t-shirt, shirt or blouse)",
		"Calça" => "a pair of pants/trousers",
		"Jaqueta" => "an outer layer (jacket or coat)",
		_ => null
	};

	var prompt = """
		This is a strict image editing task.

		Use image 1 (the original photo of the person) as the base image and keep it exactly the same.
		The person's identity must remain 100% identical.

		Do NOT change:

		* face
		* eyes
		* nose
		* mouth
		* skin
		* hair
		* head shape
		* body shape
		* pose
		* lighting
		* background
		* framing
		* camera angle
		* colors and details outside the target garment
		* graphic design elements, text, or logos outside the target garment

		Do not regenerate the person.

		Only replace the matching garment worn by the person in image 1.

		Use the garment shown in image 2 as the reference and apply it to the corresponding part of the person in a realistic way.

		Adapt the garment to the person's existing pose and body shape without changing the person's anatomy or pose.

		Match the garment's fit, folds, lighting, shadows, and perspective to image 1.

		Nothing else in image 1 should be modified.

		The final result must look like image 1 with only the target garment replaced by the garment from image 2.
		""";
	if (garmentHint is not null)
		prompt += $"\n\nThe garment in image 2 is {garmentHint}. Replace only the corresponding garment in image 1.";

	using var timeout = CancellationTokenSource.CreateLinkedTokenSource(request.HttpContext.RequestAborted);
	timeout.CancelAfter(TimeSpan.FromSeconds(90));
	try
	{
		await using var client = new Client(project: projectId, location: "global", vertexAI: true);
		await using var personStream = person.OpenReadStream();
		var personBytes = new byte[(int)person.Length];
		await personStream.ReadExactlyAsync(personBytes, request.HttpContext.RequestAborted);
		await using var garmentStream = garment.OpenReadStream();
		var garmentBytes = new byte[(int)garment.Length];
		await garmentStream.ReadExactlyAsync(garmentBytes, request.HttpContext.RequestAborted);
		var content = new Content
		{
			Role = "user",
			Parts = [
				new Part { Text = prompt },
				new Part { Text = "Image 1: original person photo" },
				Part.FromBytes(personBytes, person.ContentType),
				new Part { Text = "Image 2: reference garment" },
				Part.FromBytes(garmentBytes, garment.ContentType)
			]
		};
		// Modelo configurável (GoogleCloud:Model). Ajuste do ciclo 2 do DSR: novas tentativas
		// automáticas quando o Vertex AI responde 429 (limite de uso/cota), com espera crescente.
		var model = config["GoogleCloud:Model"] is { Length: > 0 } configured ? configured : "gemini-3-pro-image";
		var maxRetries = Math.Clamp(config.GetValue("GoogleCloud:MaxRetries", 3), 0, 3);
		var retryDelays = new[] { TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(4), TimeSpan.FromSeconds(8) }[..maxRetries];
		GenerateContentResponse? response = null;
		for (var attempt = 1; ; attempt++)
		{
			request.HttpContext.Items["tryon.attempts"] = attempt;
			try
			{
				response = await client.Models.GenerateContentAsync(
					model: model,
					contents: content,
					config: new GenerateContentConfig { ResponseModalities = ["IMAGE", "TEXT"] },
					cancellationToken: timeout.Token);
				break;
			}
			catch (ApiException exception) when (exception.StatusCode == 429 && attempt <= retryDelays.Length)
			{
				var delay = retryDelays[attempt - 1] + TimeSpan.FromMilliseconds(Random.Shared.Next(0, 1000));
				loggerFactory.CreateLogger("TryOns").LogWarning("Vertex AI 429 na tentativa {Attempt}; nova tentativa em {Delay} ms", attempt, (long)delay.TotalMilliseconds);
				await Task.Delay(delay, timeout.Token);
			}
		}
		request.HttpContext.Items["tryon.model"] = model;
		var image = response.Candidates?.SelectMany(candidate => candidate.Content?.Parts ?? [])
			.Select(part => part.InlineData).FirstOrDefault(data => data?.Data is { Length: > 0 });
		if (image?.Data is not { Length: > 0 } bytes)
			return Results.Problem("O modelo não devolveu uma imagem. Tente outras fotos.", statusCode: 502);
		return Results.Ok(new { image = $"data:{image.MimeType ?? "image/png"};base64,{Convert.ToBase64String(bytes)}" });
	}
	catch (OperationCanceledException) when (!request.HttpContext.RequestAborted.IsCancellationRequested)
	{
		return Results.Problem("O modelo demorou demais para responder. Tente novamente.", statusCode: 504);
	}
	catch (ApiException exception) when (exception.StatusCode == 429)
	{
		loggerFactory.CreateLogger("TryOns").LogError(exception, "Vertex AI 429 após todas as tentativas");
		return Results.Problem("O serviço de IA está com muitos pedidos agora. Tente novamente em instantes.", statusCode: 429);
	}
	catch (Exception exception) when (exception is not OperationCanceledException)
	{
		loggerFactory.CreateLogger("TryOns").LogError(exception, "Falha na geração Vertex AI");
		return Results.Problem("Não foi possível gerar a imagem no Vertex AI. Confira acesso, API habilitada e cotas do projeto.", statusCode: 502);
	}
});

app.Run();
