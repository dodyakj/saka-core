using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace Saka.Core.Infrastructure.Persistence;

public sealed record DatabaseSummaryDto(
    string Name,
    long SizeBytes,
    DateTimeOffset LastModified,
    bool IsActive,
    bool HasDemoData
);

public sealed record CreateDatabaseRequest(
    string MasterPassword,
    string DatabaseName,
    string CompanyName,
    string AdminEmail,
    string AdminPassword,
    bool LoadDemoData
);

public sealed record DatabaseActionRequest(
    string MasterPassword,
    string TargetName = ""
);

public interface IDatabaseManagerService
{
    string ActiveDatabase { get; }
    string GetSqliteConnectionString(string? dbName = null);
    IReadOnlyList<DatabaseSummaryDto> ListDatabases();
    Task<DatabaseSummaryDto> CreateDatabaseAsync(CreateDatabaseRequest req, CancellationToken ct = default);
    void DuplicateDatabase(string sourceName, string targetName, string masterPassword);
    void DeleteDatabase(string dbName, string masterPassword);
    byte[] ReadDatabaseBackup(string dbName);
    bool ValidateMasterPassword(string masterPassword);
    bool IsValidDbName(string name);
    /// <summary>True when at least one database file exists.</summary>
    bool HasAnyDatabase { get; }
}

public sealed partial class SqliteDatabaseManagerService : IDatabaseManagerService
{
    private readonly string _databasesDir;
    private readonly string _masterPassword;
    private readonly Func<string?> _activeDbResolver;

    [GeneratedRegex("^[a-zA-Z0-9_-]{2,40}$")]
    private static partial Regex ValidNameRegex();

    public SqliteDatabaseManagerService(
        string databasesDir,
        string masterPassword,
        Func<string?> activeDbResolver)
    {
        _databasesDir = databasesDir;
        _masterPassword = masterPassword;
        _activeDbResolver = activeDbResolver;
        Directory.CreateDirectory(_databasesDir);
    }

    public string ActiveDatabase
    {
        get
        {
            var requested = _activeDbResolver();
            if (!string.IsNullOrWhiteSpace(requested) && IsValidDbName(requested))
            {
                var p = Path.Combine(_databasesDir, $"{requested}.db");
                if (File.Exists(p)) return requested;
            }
            // no (valid) selection: the demo database, else the first existing one — never an empty new file
            if (File.Exists(Path.Combine(_databasesDir, "saka_demo.db")) || !Directory.Exists(_databasesDir)) return "saka_demo";
            var first = Directory.GetFiles(_databasesDir, "*.db").Select(Path.GetFileNameWithoutExtension).OrderBy(n => n).FirstOrDefault();
            return first ?? "saka_demo";
        }
    }

    public bool IsValidDbName(string name) => !string.IsNullOrWhiteSpace(name) && ValidNameRegex().IsMatch(name);

    public bool ValidateMasterPassword(string masterPassword) =>
        string.Equals(masterPassword, _masterPassword, StringComparison.Ordinal);

    public string GetSqliteConnectionString(string? dbName = null)
    {
        var name = !string.IsNullOrWhiteSpace(dbName) && IsValidDbName(dbName) ? dbName : ActiveDatabase;
        return $"Data Source={Path.Combine(_databasesDir, $"{name}.db")}";
    }

    public bool HasAnyDatabase => Directory.Exists(_databasesDir) && Directory.EnumerateFiles(_databasesDir, "*.db").Any();

    public IReadOnlyList<DatabaseSummaryDto> ListDatabases()
    {
        Directory.CreateDirectory(_databasesDir);
        var active = ActiveDatabase;
        return Directory.GetFiles(_databasesDir, "*.db")
            .Select(path =>
            {
                var info = new FileInfo(path);
                var name = Path.GetFileNameWithoutExtension(path);
                bool hasDemo = File.Exists(Path.Combine(_databasesDir, $"{name}.demo"));
                return new DatabaseSummaryDto(
                    name,
                    info.Length,
                    info.LastWriteTimeUtc,
                    string.Equals(name, active, StringComparison.OrdinalIgnoreCase),
                    hasDemo || string.Equals(name, "saka_demo", StringComparison.OrdinalIgnoreCase)
                );
            })
            .OrderByDescending(d => d.IsActive)
            .ThenBy(d => d.Name)
            .ToList();
    }

    public async Task<DatabaseSummaryDto> CreateDatabaseAsync(CreateDatabaseRequest req, CancellationToken ct = default)
    {
        if (!ValidateMasterPassword(req.MasterPassword))
            throw new InvalidOperationException("Master Password salah.");

        if (!IsValidDbName(req.DatabaseName))
            throw new InvalidOperationException("Nama database hanya boleh huruf, angka, '-' atau '_' (2-40 karakter).");

        var dbPath = Path.Combine(_databasesDir, $"{req.DatabaseName}.db");
        if (File.Exists(dbPath))
            throw new InvalidOperationException($"Database '{req.DatabaseName}' sudah ada.");

        var opts = new DbContextOptionsBuilder<SakaDbContext>()
            .UseSqlite($"Data Source={dbPath}")
            .Options;

        await using var db = new SakaDbContext(opts);
        await DatabaseSeeder.SeedDatabaseAsync(
            db,
            loadDemoData: req.LoadDemoData,
            customCompanyName: string.IsNullOrWhiteSpace(req.CompanyName) ? req.DatabaseName : req.CompanyName.Trim(),
            customAdminEmail: string.IsNullOrWhiteSpace(req.AdminEmail) ? null : req.AdminEmail.Trim(),
            customAdminPassword: string.IsNullOrWhiteSpace(req.AdminPassword) ? null : req.AdminPassword,
            ct: ct);

        if (req.LoadDemoData)
            await File.WriteAllTextAsync(Path.Combine(_databasesDir, $"{req.DatabaseName}.demo"), "1", ct);

        var info = new FileInfo(dbPath);
        return new DatabaseSummaryDto(req.DatabaseName, info.Length, info.LastWriteTimeUtc, false, req.LoadDemoData);
    }

    public void DuplicateDatabase(string sourceName, string targetName, string masterPassword)
    {
        if (!ValidateMasterPassword(masterPassword))
            throw new InvalidOperationException("Master Password salah.");
        if (!IsValidDbName(sourceName) || !IsValidDbName(targetName))
            throw new InvalidOperationException("Nama database tidak valid.");

        var src = Path.Combine(_databasesDir, $"{sourceName}.db");
        var dst = Path.Combine(_databasesDir, $"{targetName}.db");
        if (!File.Exists(src)) throw new InvalidOperationException("Database sumber tidak ditemukan.");
        if (File.Exists(dst)) throw new InvalidOperationException("Database tujuan sudah ada.");

        File.Copy(src, dst);
        var srcDemo = Path.Combine(_databasesDir, $"{sourceName}.demo");
        if (File.Exists(srcDemo)) File.Copy(srcDemo, Path.Combine(_databasesDir, $"{targetName}.demo"));
    }

    public void DeleteDatabase(string dbName, string masterPassword)
    {
        if (!ValidateMasterPassword(masterPassword))
            throw new InvalidOperationException("Master Password salah.");
        if (!IsValidDbName(dbName))
            throw new InvalidOperationException("Nama database tidak valid.");
        if (string.Equals(dbName, "saka_demo", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Database default 'saka_demo' tidak dapat dihapus.");

        var path = Path.Combine(_databasesDir, $"{dbName}.db");
        if (!File.Exists(path)) throw new InvalidOperationException("Database tidak ditemukan.");
        File.Delete(path);
        var demoFlag = Path.Combine(_databasesDir, $"{dbName}.demo");
        if (File.Exists(demoFlag)) File.Delete(demoFlag);
    }

    public byte[] ReadDatabaseBackup(string dbName)
    {
        if (!IsValidDbName(dbName))
            throw new InvalidOperationException("Nama database tidak valid.");
        var path = Path.Combine(_databasesDir, $"{dbName}.db");
        if (!File.Exists(path))
            throw new InvalidOperationException("Database tidak ditemukan.");
        return File.ReadAllBytes(path);
    }
}
