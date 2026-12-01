using System.Security.Cryptography;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Kredensial (akun demo, master password) dibaca dari environment / file <c>.env</c>,
/// tidak pernah di-hardcode di source. Jika variabel kosong, dibuat password acak
/// sekali per proses dan dicetak ke console supaya admin tetap bisa masuk.
/// </summary>
public static class SakaSecrets
{
    private static readonly Dictionary<string, string> Generated = new();
    private static readonly object Gate = new();

    public static string Get(string key, string fallback) =>
        Environment.GetEnvironmentVariable(key) is { Length: > 0 } v ? v : fallback;

    public static string GetSecret(string key)
    {
        if (Environment.GetEnvironmentVariable(key) is { Length: > 0 } v) return v;
        lock (Gate)
        {
            if (!Generated.TryGetValue(key, out var pwd))
            {
                pwd = Convert.ToBase64String(RandomNumberGenerator.GetBytes(18)).Replace('/', '_').Replace('+', '-');
                Generated[key] = pwd;
                Console.WriteLine($"[SAKA] {key} tidak di-set di .env — password acak dibuat: {pwd}");
            }
            return pwd;
        }
    }

    /// <summary>Muat file .env (KEY=VALUE) dari direktori kerja atau induknya. Variabel yang sudah ada tidak ditimpa.</summary>
    public static void LoadDotEnv(string startDirectory)
    {
        var dir = new DirectoryInfo(startDirectory);
        while (dir is not null)
        {
            var path = Path.Combine(dir.FullName, ".env");
            if (File.Exists(path))
            {
                foreach (var raw in File.ReadAllLines(path))
                {
                    var line = raw.Trim();
                    if (line.Length == 0 || line.StartsWith('#')) continue;
                    var idx = line.IndexOf('=');
                    if (idx <= 0) continue;
                    var key = line[..idx].Trim();
                    var val = line[(idx + 1)..].Trim().Trim('"', '\'');
                    if (Environment.GetEnvironmentVariable(key) is null)
                        Environment.SetEnvironmentVariable(key, val);
                }
                return;
            }
            dir = dir.Parent;
        }
    }
}
