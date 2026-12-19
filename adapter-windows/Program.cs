using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using PhotoboothAndra.DigiCamAdapter;

var builder = WebApplication.CreateBuilder(args);

var port = builder.Configuration.GetValue("Adapter:Port", 5520);
var authToken = builder.Configuration["Adapter:AuthToken"] ?? "andra-local-adapter-token";
var allowedOrigins = builder.Configuration.GetSection("Adapter:AllowedOrigins").Get<string[]>()
    ?? new[] { "http://localhost:5173", "http://127.0.0.1:5173" };

builder.WebHost.UseUrls($"http://127.0.0.1:{port}");

builder.Services.AddCors(options =>
{
    options.AddPolicy("AdapterCors", policy =>
    {
        policy.SetIsOriginAllowed(origin =>
        {
            if (string.IsNullOrWhiteSpace(origin)) return true;
            if (allowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase)) return true;
            if (Uri.TryCreate(origin, UriKind.Absolute, out var uri))
            {
                return uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
                    || uri.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase)
                    || uri.Host.EndsWith(".vercel.app", StringComparison.OrdinalIgnoreCase);
            }
            return false;
        })
        .AllowAnyHeader()
        .AllowAnyMethod();
    });
});

builder.Services.AddSingleton<DigiCamControlService>();

var app = builder.Build();

// Support Chrome/Edge Private Network Access (HTTPS Vercel -> http://127.0.0.1:5520)
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Headers.ContainsKey("Access-Control-Request-Private-Network"))
    {
        ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
    }
    await next();
});

app.UseCors("AdapterCors");
app.UseWebSockets();

// Auth middleware for all adapter endpoints
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Method == "OPTIONS")
    {
        await next();
        return;
    }

    var token = ctx.Request.Headers["X-Adapter-Token"].FirstOrDefault()
        ?? ctx.Request.Query["token"].FirstOrDefault();

    if (token != authToken)
    {
        ctx.Response.StatusCode = 401;
        await ctx.Response.WriteAsJsonAsync(new { error = "Unauthorized adapter client." });
        return;
    }

    await next();
});

var wsClients = new ConcurrentDictionary<string, WsClient>();
var svc = app.Services.GetRequiredService<DigiCamControlService>();

async Task BroadcastJsonAsync(string eventName, object? data)
{
    var json = JsonSerializer.Serialize(new { @event = eventName, data });
    var bytes = Encoding.UTF8.GetBytes(json);
    foreach (var (id, client) in wsClients)
    {
        if (client.Socket.State != WebSocketState.Open)
        {
            wsClients.TryRemove(id, out _);
            continue;
        }
        await client.SendLock.WaitAsync();
        try
        {
            if (client.Socket.State == WebSocketState.Open)
            {
                await client.Socket.SendAsync(bytes, WebSocketMessageType.Text, true, CancellationToken.None);
            }
        }
        catch
        {
            wsClients.TryRemove(id, out _);
        }
        finally
        {
            client.SendLock.Release();
        }
    }
}

async Task BroadcastBinaryFrameAsync(byte[] jpegBytes)
{
    foreach (var (id, client) in wsClients)
    {
        if (client.Socket.State != WebSocketState.Open)
        {
            wsClients.TryRemove(id, out _);
            continue;
        }
        if (!client.SendLock.Wait(0)) continue;
        try
        {
            if (client.Socket.State == WebSocketState.Open)
            {
                await client.Socket.SendAsync(jpegBytes, WebSocketMessageType.Binary, true, CancellationToken.None);
            }
        }
        catch
        {
            wsClients.TryRemove(id, out _);
        }
        finally
        {
            client.SendLock.Release();
        }
    }
}

svc.OnEvent += (evt, payload) => _ = BroadcastJsonAsync(evt, payload);
svc.OnLiveViewFrame += (bytes) => _ = BroadcastBinaryFrameAsync(bytes);

// WebSocket endpoint
app.Map("/ws", async (HttpContext ctx) =>
{
    if (!ctx.WebSockets.IsWebSocketRequest)
    {
        ctx.Response.StatusCode = 400;
        return;
    }

    using var ws = await ctx.WebSockets.AcceptWebSocketAsync();
    var id = Guid.NewGuid().ToString("N");
    wsClients[id] = new WsClient(ws);

    await BroadcastJsonAsync("camera.status", svc.GetStatusSnapshot());

    var buffer = new byte[1024];
    while (ws.State == WebSocketState.Open)
    {
        var result = await ws.ReceiveAsync(buffer, CancellationToken.None);
        if (result.MessageType == WebSocketMessageType.Close) break;
    }

    wsClients.TryRemove(id, out _);
    if (ws.State == WebSocketState.Open)
    {
        await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "Closed", CancellationToken.None);
    }
});

// Clean Adapter API Contract
app.MapGet("/health", () => Results.Ok(svc.GetHealthSnapshot()));
app.MapGet("/camera/status", () => Results.Ok(svc.GetStatusSnapshot()));

app.MapPost("/camera/liveview/start", async (CancellationToken ct) =>
    Results.Ok(await svc.EnsureLiveViewAsync(ct)));

app.MapGet("/camera/liveview", async (HttpContext ctx, string? format, CancellationToken ct) =>
{
    if (string.Equals(format, "jpeg", StringComparison.OrdinalIgnoreCase))
    {
        var frame = svc.GetLatestFrame();
        if (frame is null || frame.Length == 0)
        {
            return Results.NotFound(new { error = "No Live View frame available yet." });
        }
        return Results.File(frame, "image/jpeg");
    }

    ctx.Response.StatusCode = 200;
    ctx.Response.ContentType = "multipart/x-mixed-replace; boundary=frame";
    ctx.Response.Headers.CacheControl = "no-store, no-cache";

    byte[]? lastSent = null;
    while (!ct.IsCancellationRequested)
    {
        var frame = svc.GetLatestFrame();
        if (frame is not null && frame.Length > 0 && !ReferenceEquals(frame, lastSent))
        {
            lastSent = frame;
            var header = Encoding.ASCII.GetBytes($"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: {frame.Length}\r\n\r\n");
            await ctx.Response.Body.WriteAsync(header, ct);
            await ctx.Response.Body.WriteAsync(frame, ct);
            await ctx.Response.Body.WriteAsync("\r\n"u8.ToArray(), ct);
            await ctx.Response.Body.FlushAsync(ct);
        }
        await Task.Delay(33, ct);
    }
    return Results.Empty;
});

app.MapPost("/camera/capture", async (CancellationToken ct) =>
{
    try
    {
        var record = await svc.CapturePhotoAsync(ct);
        return Results.Ok(record);
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapGet("/camera/capture/{captureId}/image", (string captureId) =>
{
    var rec = svc.GetCapture(captureId);
    if (rec?.FilePath is null || !File.Exists(rec.FilePath))
    {
        return Results.NotFound(new { error = "Captured image file not found." });
    }
    return Results.File(rec.FilePath, "image/jpeg", rec.FileName);
});

app.Run();

sealed class WsClient(WebSocket socket)
{
    public WebSocket Socket { get; } = socket;
    public SemaphoreSlim SendLock { get; } = new(1, 1);
}
