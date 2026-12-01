using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Saka.Modules.AiChat;

public sealed class LlmException(string message) : Exception(message);

public sealed record AiModelInfo(string Id, string Name, int? ContextLength, string? PromptPrice, string? CompletionPrice);

/// <summary>
/// Minimal LLM client: OpenAI-compatible Chat Completions (OpenRouter, OpenAI, Ollama, LM Studio, vLLM, Groq...)
/// and Anthropic Messages API.
/// </summary>
public static class LlmClient
{
    private static HttpRequestMessage Request(HttpMethod method, string url, AiSettings s, string? apiKey, object? body = null)
    {
        var req = new HttpRequestMessage(method, url);
        if (s.Provider == "anthropic")
        {
            if (!string.IsNullOrWhiteSpace(apiKey)) req.Headers.Add("x-api-key", apiKey);
            req.Headers.Add("anthropic-version", "2023-06-01");
        }
        else if (!string.IsNullOrWhiteSpace(apiKey))
        {
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        }
        if (s.Provider == "openrouter") req.Headers.Add("X-Title", "SAKA ERP");
        if (body is not null) req.Content = JsonContent.Create(body);
        return req;
    }

    private static async Task<JsonNode> SendAsync(HttpClient http, HttpRequestMessage req, CancellationToken ct)
    {
        HttpResponseMessage res;
        try
        {
            res = await http.SendAsync(req, ct);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new LlmException("Timeout menghubungi provider AI.");
        }
        catch (HttpRequestException ex)
        {
            throw new LlmException($"Tidak bisa terhubung ke {req.RequestUri?.Host}: {ex.Message}");
        }

        var text = await res.Content.ReadAsStringAsync(ct);
        JsonNode? json = null;
        try { json = JsonNode.Parse(text); } catch (JsonException) { }

        if (!res.IsSuccessStatusCode)
        {
            var msg = json?["error"]?["message"]?.GetValue<string>()
                      ?? json?["error"]?.ToString()
                      ?? (text.Length > 200 ? text[..200] : text);
            throw new LlmException($"HTTP {(int)res.StatusCode}: {msg}");
        }
        return json ?? throw new LlmException("Respons provider bukan JSON.");
    }

    public static async Task<string> CompleteAsync(
        HttpClient http, AiSettings s, string? apiKey, string system, IReadOnlyList<AiHistoryMessage> messages, CancellationToken ct)
    {
        if (s.Provider == "saka") throw new LlmException("Mode SAKA-AI bawaan tidak memakai model eksternal.");
        if (string.IsNullOrWhiteSpace(s.Model)) throw new LlmException("Model belum dipilih.");
        if (s.Provider != "custom" && string.IsNullOrWhiteSpace(apiKey)) throw new LlmException("API key belum diisi.");

        var baseUrl = s.BaseUrl.TrimEnd('/');
        if (s.Provider == "anthropic")
        {
            var body = new
            {
                model = s.Model,
                system,
                max_tokens = s.MaxTokens,
                temperature = s.Temperature,
                messages = messages.Select(m => new { role = m.Role, content = m.Content })
            };
            var json = await SendAsync(http, Request(HttpMethod.Post, $"{baseUrl}/messages", s, apiKey, body), ct);
            var parts = json["content"]?.AsArray()
                .Where(c => c?["type"]?.GetValue<string>() == "text")
                .Select(c => c!["text"]!.GetValue<string>());
            var answer = parts is null ? null : string.Join("", parts);
            return string.IsNullOrWhiteSpace(answer) ? throw new LlmException("Model tidak mengembalikan teks.") : answer;
        }
        else
        {
            var all = new List<object> { new { role = "system", content = system } };
            all.AddRange(messages.Select(m => new { role = m.Role, content = m.Content }));
            var body = new { model = s.Model, messages = all, temperature = s.Temperature, max_tokens = s.MaxTokens };
            var json = await SendAsync(http, Request(HttpMethod.Post, $"{baseUrl}/chat/completions", s, apiKey, body), ct);
            var answer = json["choices"]?[0]?["message"]?["content"]?.ToString();
            return string.IsNullOrWhiteSpace(answer) ? throw new LlmException("Model tidak mengembalikan teks.") : answer;
        }
    }

    public static async Task<List<AiModelInfo>> ListModelsAsync(HttpClient http, AiSettings s, string? apiKey, CancellationToken ct)
    {
        if (s.Provider == "saka") return [];
        var baseUrl = s.BaseUrl.TrimEnd('/');
        var url = s.Provider == "anthropic" ? $"{baseUrl}/models?limit=100" : $"{baseUrl}/models";
        var json = await SendAsync(http, Request(HttpMethod.Get, url, s, apiKey), ct);
        var data = json["data"]?.AsArray() ?? json["models"]?.AsArray() ?? [];
        return data
            .Where(m => m?["id"] is not null)
            .Select(m => new AiModelInfo(
                m!["id"]!.ToString(),
                m["name"]?.ToString() ?? m["display_name"]?.ToString() ?? m["id"]!.ToString(),
                m["context_length"] is JsonValue cl && cl.TryGetValue<int>(out var n) ? n : null,
                m["pricing"]?["prompt"]?.ToString(),
                m["pricing"]?["completion"]?.ToString()))
            .OrderBy(m => m.Id, StringComparer.OrdinalIgnoreCase)
            .Take(1000)
            .ToList();
    }
}
