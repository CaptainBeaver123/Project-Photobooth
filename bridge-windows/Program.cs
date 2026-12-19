using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using PhotoboothAndra.CanonBridge;

var builder = WebApplication.CreateBuilder(args);

var port = builder.Configuration.GetValue("Bridge:Port", 5055);
var authToken = builder.Configuration["Bridge:AuthToken"] ?? "andra-local-bridge-token";
var allowedOrigins = builder.Configuration.GetSection("Bridge:AllowedOrigins").Get<string[]>()
    ?? new[] { "http://localhost:5173", "http://127.0.0.1:5173" };

builder.WebHost.UseUrls($"http://127.0.0.1:{port}");

builder.Services.AddCors(options =>
{
    options.AddPolicy("BridgeCors", policy =>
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

builder.Services.AddSingleton<EdsdkCameraService>();

var app = builder.Build();

// Support Chrome/Edge Private Network Access (HTTPS Vercel -> http://127.0.0.1:5055)
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Headers.ContainsKey("Access-Control-Request-Private-Network"))
    {
        ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
    }
    await next();
});

app.UseCors("BridgeCors");
app.UseWebSockets();

// Auth middleware for /api/* and /ws
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Method == "OPTIONS")
    {
        await next();
        return;
    }

    var token = ctx.Request.Headers["X-Bridge-Token"].FirstOrDefault()
        ?? ctx.Request.Query["token"].FirstOrDefault();

    if (token != authToken)
    {
        ctx.Response.StatusCode = 401;
        await ctx.Response.WriteAsJsonAsync(new { error = "Unauthorized bridge client." });
        return;
    }

    await next();
});

var wsClients = new ConcurrentDictionary<string, WsClient>();
var cameraService = app.Services.GetRequiredService<EdsdkCameraService>();
byte[]? latestEvfFrame = null;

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
        catch (Exception ex)
        {
            app.Logger.LogWarning("WS JSON send error: {Message}", ex.Message);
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
    latestEvfFrame = jpegBytes;
    foreach (var (id, client) in wsClients)
    {
        if (client.Socket.State != WebSocketState.Open)
        {
            wsClients.TryRemove(id, out _);
            continue;
        }
        // Drop overlapping frame if previous SendAsync is still in flight
        if (!client.SendLock.Wait(0)) continue;
        try
        {
            if (client.Socket.State == WebSocketState.Open)
            {
                await client.Socket.SendAsync(jpegBytes, WebSocketMessageType.Binary, true, CancellationToken.None);
            }
        }
        catch (Exception ex)
        {
            app.Logger.LogWarning("WS frame send error: {Message}", ex.Message);
            wsClients.TryRemove(id, out _);
        }
        finally
        {
            client.SendLock.Release();
        }
    }
}

cameraService.OnEvent += (evt, payload) => _ = BroadcastJsonAsync(evt, payload);
cameraService.OnLiveViewFrame += (bytes) => _ = BroadcastBinaryFrameAsync(bytes);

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
    var client = new WsClient(ws);
    wsClients[id] = client;

    await BroadcastJsonAsync("camera.status", cameraService.GetStatusSnapshot());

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

// Diagnostic latest EVF frame endpoint
app.MapGet("/api/camera/liveview/latest", () =>
{
    var frame = latestEvfFrame;
    if (frame is null || frame.Length == 0)
    {
        return Results.NotFound(new
        {
            error = "No Live View frame captured yet.",
            status = cameraService.GetStatusSnapshot()
        });
    }
    return Results.File(frame, "image/jpeg");
});

// REST API Endpoints
app.MapGet("/api/camera/status", () => Results.Ok(cameraService.GetStatusSnapshot()));
app.MapGet("/api/camera/info", () => Results.Ok(cameraService.GetStatusSnapshot()));

app.MapPost("/api/camera/connect", async () =>
{
    try { return Results.Ok(await cameraService.ConnectAsync()); }
    catch (Exception ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/camera/disconnect", async () =>
{
    return Results.Ok(await cameraService.DisconnectAsync());
});

app.MapPost("/api/camera/liveview/start", async () =>
{
    try { return Results.Ok(await cameraService.StartLiveViewAsync()); }
    catch (Exception ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/camera/liveview/stop", async () =>
{
    return Results.Ok(await cameraService.StopLiveViewAsync());
});

app.MapPost("/api/camera/capture", async () =>
{
    try
    {
        var record = await cameraService.CapturePhotoAsync();
        return Results.Ok(record);
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapGet("/api/camera/capture/{captureId}", (string captureId) =>
{
    var rec = cameraService.GetCapture(captureId);
    return rec is null ? Results.NotFound(new { error = "Capture not found" }) : Results.Ok(rec);
});

app.MapGet("/api/camera/capture/{captureId}/image", (string captureId) =>
{
    var rec = cameraService.GetCapture(captureId);
    if (rec?.FilePath is null || !File.Exists(rec.FilePath))
    {
        return Results.NotFound(new { error = "Image file not found" });
    }
    return Results.File(rec.FilePath, "image/jpeg", rec.FileName);
});

app.MapGet("/api/camera/settings", async () =>
{
    try { return Results.Ok(await cameraService.GetSettingsAsync()); }
    catch (Exception ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/camera/settings", async (DslrCameraSettings next) =>
{
    try { return Results.Ok(await cameraService.UpdateSettingsAsync(next)); }
    catch (Exception ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.Run();

sealed class WsClient(WebSocket socket)
{
    public WebSocket Socket { get; } = socket;
    public SemaphoreSlim SendLock { get; } = new(1, 1);
}
