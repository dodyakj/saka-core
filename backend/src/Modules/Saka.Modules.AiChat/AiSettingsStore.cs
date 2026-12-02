using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Hosting;

namespace Saka.Modules.AiChat;

/// <summary>Payload from the AI Settings form. ApiKey null/empty = keep the stored key.</summary>
public sealed record AiSettingsInput(
    string Provider,
    string? BaseUrl,
    string? Model,
    string? ApiKey,
    double? Temperature,
    int? MaxTokens,
    string? SystemPrompt,
    bool? ClearApiKey = null);

public sealed record AiSettings(
    string Provider,
    string BaseUrl,
    string Model,
    double Temperature,
    int MaxTokens,
    string? SystemPrompt,
    string? ApiKeyProtected,
    string? ApiKeyHint,
    DateTime? UpdatedAt,
    string Source)
{
    public bool IsUsable(string? apiKey) =>
        Provider != "saka" && !string.IsNullOrWhiteSpace(Model) && !string.IsNullOrWhiteSpace(BaseUrl) &&
        (Provider == "custom" || !string.IsNullOrWhiteSpace(apiKey));
}

/// <summary>
/// Per-company AI provider settings stored in App_Data/ai/{companyId}.json.
/// API key is encrypted with ASP.NET Data Protection and never returned to clients.
/// Falls back to SAKA_AI_* environment variables (.env) when no file exists.
/// </summary>
public sealed class AiSettingsStore
{
    public static readonly Dictionary<string, (string BaseUrl, string Model, string Label)> Providers = new()
    {
        ["openrouter"] = ("https://openrouter.ai/api/v1", "openrouter/free", "OpenRouter"),
        ["openai"] = ("https://api.openai.com/v1", "", "OpenAI"),
        ["anthropic"] = ("https://api.anthropic.com/v1", "claude-sonnet-5-5", "Anthropic (Claude)"),
        ["custom"] = ("http://localhost:11434/v1", "", "Custom OpenAI-compatible (Ollama, LM Studio, vLLM, Groq...)"),
        ["saka"] = ("", "", "SAKA-AI bawaan (tanpa model eksternal)")
    };

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true };
    private readonly string _dir;
    private readonly IDataProtector _protector;
    private readonly object _lock = new();

    public AiSettingsStore(IHostEnvironment env, IDataProtectionProvider dp)
    {
        _dir = Path.Combine(env.ContentRootPath, "App_Data", "ai");
        _protector = dp.CreateProtector("Saka.AiChat.ApiKey.v1");
    }

    private string PathFor(Guid companyId) => Path.Combine(_dir, $"{companyId:N}.json");

    public AiSettings Get(Guid companyId)
    {
        var path = PathFor(companyId);
        if (File.Exists(path))
        {
            try
            {
                var s = JsonSerializer.Deserialize<AiSettings>(File.ReadAllText(path));
                if (s is not null) return s with { Source = "settings", Provider = s.Provider == "disabled" ? "saka" : s.Provider };
            }
            catch (JsonException) { /* fall through to env */ }
        }

        var provider = (Environment.GetEnvironmentVariable("SAKA_AI_PROVIDER") ?? "").Trim().ToLowerInvariant();
        var envKey = Environment.GetEnvironmentVariable("SAKA_AI_API_KEY");
        if (string.IsNullOrEmpty(provider))
            provider = string.IsNullOrWhiteSpace(envKey) ? "saka" : "openrouter";
        if (provider == "disabled" || !Providers.ContainsKey(provider)) provider = "saka";
        var def = Providers[provider];
        return new AiSettings(
            provider,
            Environment.GetEnvironmentVariable("SAKA_AI_BASE_URL") is { Length: > 0 } b ? b : def.BaseUrl,
            Environment.GetEnvironmentVariable("SAKA_AI_MODEL") is { Length: > 0 } m ? m : def.Model,
            0.2, 1200, null, null,
            string.IsNullOrWhiteSpace(envKey) ? null : Hint(envKey),
            null,
            string.IsNullOrWhiteSpace(envKey) && provider == "saka" ? "default" : "env");
    }

    public string? GetApiKey(Guid companyId)
    {
        var s = Get(companyId);
        if (s.Source == "settings")
        {
            string? stored = null;
            if (!string.IsNullOrEmpty(s.ApiKeyProtected))
            {
                try { stored = _protector.Unprotect(s.ApiKeyProtected); }
                catch (System.Security.Cryptography.CryptographicException) { stored = null; }
            }
            if (stored is not null && KeyProblem(s.Provider, stored) is null) return stored;
            // no usable stored key (e.g. an autofilled password was saved): fall back to the server key
            var env = Environment.GetEnvironmentVariable("SAKA_AI_API_KEY");
            return !string.IsNullOrWhiteSpace(env) && KeyProblem(s.Provider, env.Trim()) is null ? env.Trim() : stored;
        }
        return Environment.GetEnvironmentVariable("SAKA_AI_API_KEY");
    }

    public static string? Validate(AiSettingsInput input)
    {
        if (!Providers.ContainsKey(input.Provider ?? "")) return "Provider tidak dikenal.";
        if (input.Provider != "saka")
        {
            var url = string.IsNullOrWhiteSpace(input.BaseUrl) ? Providers[input.Provider].BaseUrl : input.BaseUrl;
            if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http"))
                return "Base URL tidak valid.";
        }
        if (input.Temperature is < 0 or > 2) return "Temperature harus 0 – 2.";
        if (input.MaxTokens is < 64 or > 32000) return "Max tokens harus 64 – 32000.";
        if (input.SystemPrompt?.Length > 4000) return "Instruksi tambahan maks 4000 karakter.";
        if (input.ApiKey?.Length > 500) return "API key terlalu panjang.";
        if (!string.IsNullOrWhiteSpace(input.ApiKey) && KeyProblem(input.Provider!, input.ApiKey.Trim()) is { } problem) return problem;
        return null;
    }

    /// <summary>
    /// Rejects values that are clearly not an API key for the provider — typically a login password the browser
    /// autofilled into the key field. Null = looks fine.
    /// </summary>
    public static string? KeyProblem(string provider, string key)
    {
        if (key.Any(char.IsWhiteSpace)) return "API key tidak boleh mengandung spasi.";
        var prefix = provider switch { "openrouter" => "sk-or-", "anthropic" => "sk-ant-", _ => null };
        if (prefix is not null && !key.StartsWith(prefix, StringComparison.Ordinal))
            return $"Ini bukan API key {Providers[provider].Label} (harus diawali \"{prefix}\"). Kemungkinan browser mengisi password login secara otomatis — kosongkan kolomnya lalu tempel key yang benar.";
        if (key.Length < 20) return "API key terlalu pendek.";
        return null;
    }

    /// <summary>Merge form input over stored settings (without saving) — used by Test & model list.</summary>
    public (AiSettings Settings, string? ApiKey) Resolve(Guid companyId, AiSettingsInput input)
    {
        var current = Get(companyId);
        var def = Providers.GetValueOrDefault(input.Provider ?? "", Providers["openrouter"]);
        var key = !string.IsNullOrWhiteSpace(input.ApiKey) ? input.ApiKey.Trim()
            : input.ClearApiKey == true ? null
            : StoredKeyFor(companyId, input.Provider ?? current.Provider);
        var s = current with
        {
            Provider = input.Provider ?? current.Provider,
            BaseUrl = string.IsNullOrWhiteSpace(input.BaseUrl) ? def.BaseUrl : input.BaseUrl.Trim().TrimEnd('/'),
            Model = string.IsNullOrWhiteSpace(input.Model) ? def.Model : input.Model.Trim(),
            Temperature = input.Temperature ?? current.Temperature,
            MaxTokens = input.MaxTokens ?? current.MaxTokens,
            SystemPrompt = input.SystemPrompt
        };
        return (s, key);
    }

    /// <summary>The stored key only if it suits the provider (so an invalid saved value is not kept on the next save).</summary>
    private string? StoredKeyFor(Guid companyId, string provider)
    {
        var k = GetApiKey(companyId);
        return k is not null && KeyProblem(provider, k) is null ? k : null;
    }

    public AiSettings Save(Guid companyId, AiSettingsInput input)
    {
        var (s, key) = Resolve(companyId, input);
        var saved = s with
        {
            ApiKeyProtected = string.IsNullOrWhiteSpace(key) ? null : _protector.Protect(key),
            ApiKeyHint = string.IsNullOrWhiteSpace(key) ? null : Hint(key),
            UpdatedAt = DateTime.UtcNow,
            Source = "settings"
        };
        lock (_lock)
        {
            Directory.CreateDirectory(_dir);
            var path = PathFor(companyId);
            File.WriteAllText(path, JsonSerializer.Serialize(saved, Json));
            if (!OperatingSystem.IsWindows())
                File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        }
        return saved;
    }

    public object ToView(AiSettings s) => new
    {
        provider = s.Provider,
        baseUrl = s.BaseUrl,
        model = s.Model,
        temperature = s.Temperature,
        maxTokens = s.MaxTokens,
        systemPrompt = s.SystemPrompt,
        hasApiKey = s.ApiKeyHint is not null,
        // a saved value that is not a key for this provider (e.g. an autofilled password): flag it, never echo its start
        apiKeyInvalid = HintLooksWrong(s),
        apiKeyHint = HintLooksWrong(s) ? "••••" : s.ApiKeyHint,
        updatedAt = s.UpdatedAt,
        source = s.Source,
        providers = Providers.Select(p => new { id = p.Key, label = p.Value.Label, baseUrl = p.Value.BaseUrl, defaultModel = p.Value.Model })
    };

    private static bool HintLooksWrong(AiSettings s)
    {
        if (s.ApiKeyHint is null || s.Source != "settings") return false;
        var prefix = s.Provider switch { "openrouter" => "sk-or-", "anthropic" => "sk-ant", _ => null };
        return prefix is not null && !s.ApiKeyHint.StartsWith(prefix, StringComparison.Ordinal);
    }

    private static string Hint(string key) =>
        key.Length <= 8 ? "••••" : $"{key[..Math.Min(6, key.Length / 3)]}••••{key[^4..]}";
}
