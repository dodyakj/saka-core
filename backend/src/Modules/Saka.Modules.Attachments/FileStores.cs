using System.Text.Json;
using Microsoft.Extensions.Logging;
using Minio;
using Minio.DataModel.Args;
using Minio.Exceptions;

namespace Saka.Modules.Attachments;

public sealed record AttachmentInfo(string Id, string FileName, long Size, string ContentType, DateTime UploadedAt, string? UploadedBy);

public interface IFileStore
{
    string Backend { get; }
    string Location { get; }
    Task<AttachmentInfo> SaveAsync(string prefix, string id, string fileName, string contentType, Stream data, long size, string? user, CancellationToken ct);
    Task<List<AttachmentInfo>> ListAsync(string prefix, CancellationToken ct);
    Task<(Stream Stream, AttachmentInfo Info)?> OpenAsync(string prefix, string id, CancellationToken ct);
    Task<bool> DeleteAsync(string prefix, string id, CancellationToken ct);
}

/// <summary>Local filestore: {root}/{prefix}/{id}.bin + {id}.json (metadata).</summary>
public sealed class LocalFileStore(string root) : IFileStore
{
    public string Backend => "local";
    public string Location => root;

    private string Dir(string prefix) => Path.Combine(root, prefix.Replace('/', Path.DirectorySeparatorChar));

    public async Task<AttachmentInfo> SaveAsync(string prefix, string id, string fileName, string contentType, Stream data, long size, string? user, CancellationToken ct)
    {
        var dir = Dir(prefix);
        Directory.CreateDirectory(dir);
        await using (var fs = File.Create(Path.Combine(dir, id + ".bin")))
            await data.CopyToAsync(fs, ct);
        var info = new AttachmentInfo(id, fileName, size, contentType, DateTime.UtcNow, user);
        await File.WriteAllTextAsync(Path.Combine(dir, id + ".json"), JsonSerializer.Serialize(info), ct);
        return info;
    }

    public async Task<List<AttachmentInfo>> ListAsync(string prefix, CancellationToken ct)
    {
        var dir = Dir(prefix);
        if (!Directory.Exists(dir)) return [];
        var list = new List<AttachmentInfo>();
        foreach (var meta in Directory.EnumerateFiles(dir, "*.json"))
        {
            try
            {
                var info = JsonSerializer.Deserialize<AttachmentInfo>(await File.ReadAllTextAsync(meta, ct));
                if (info is not null && File.Exists(Path.ChangeExtension(meta, ".bin"))) list.Add(info);
            }
            catch (JsonException) { }
        }
        return list.OrderByDescending(a => a.UploadedAt).ToList();
    }

    public async Task<(Stream Stream, AttachmentInfo Info)?> OpenAsync(string prefix, string id, CancellationToken ct)
    {
        var dir = Dir(prefix);
        var meta = Path.Combine(dir, id + ".json");
        var bin = Path.Combine(dir, id + ".bin");
        if (!File.Exists(meta) || !File.Exists(bin)) return null;
        var info = JsonSerializer.Deserialize<AttachmentInfo>(await File.ReadAllTextAsync(meta, ct));
        return info is null ? null : (File.OpenRead(bin), info);
    }

    public Task<bool> DeleteAsync(string prefix, string id, CancellationToken ct)
    {
        var dir = Dir(prefix);
        var bin = Path.Combine(dir, id + ".bin");
        var existed = File.Exists(bin);
        File.Delete(bin);
        File.Delete(Path.Combine(dir, id + ".json"));
        return Task.FromResult(existed);
    }
}

/// <summary>MinIO / S3-compatible store. Object key = {prefix}/{id}; metadata in x-amz-meta-*.</summary>
public sealed class MinioFileStore(IMinioClient client, string bucket, string endpoint) : IFileStore
{
    public string Backend => "minio";
    public string Location => $"{endpoint}/{bucket}";

    private static string Enc(string s) => Uri.EscapeDataString(s);
    private static string Dec(string? s) => s is null ? "" : Uri.UnescapeDataString(s);

    public async Task EnsureBucketAsync(CancellationToken ct)
    {
        if (!await client.BucketExistsAsync(new BucketExistsArgs().WithBucket(bucket), ct))
            await client.MakeBucketAsync(new MakeBucketArgs().WithBucket(bucket), ct);
    }

    public async Task<AttachmentInfo> SaveAsync(string prefix, string id, string fileName, string contentType, Stream data, long size, string? user, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        await client.PutObjectAsync(new PutObjectArgs()
            .WithBucket(bucket)
            .WithObject($"{prefix}/{id}")
            .WithStreamData(data)
            .WithObjectSize(size)
            .WithContentType(contentType)
            .WithHeaders(new Dictionary<string, string>
            {
                ["x-amz-meta-filename"] = Enc(fileName),
                ["x-amz-meta-uploaded-by"] = Enc(user ?? ""),
                ["x-amz-meta-uploaded-at"] = now.ToString("O")
            }), ct);
        return new AttachmentInfo(id, fileName, size, contentType, now, user);
    }

    private async Task<AttachmentInfo?> StatAsync(string key, CancellationToken ct)
    {
        try
        {
            var st = await client.StatObjectAsync(new StatObjectArgs().WithBucket(bucket).WithObject(key), ct);
            string? Meta(string k) =>
                st.MetaData.FirstOrDefault(m => m.Key.Equals(k, StringComparison.OrdinalIgnoreCase) || m.Key.Equals("x-amz-meta-" + k, StringComparison.OrdinalIgnoreCase)).Value;
            var at = DateTime.TryParse(Meta("uploaded-at"), null, System.Globalization.DateTimeStyles.RoundtripKind, out var d) ? d : st.LastModified;
            var by = Dec(Meta("uploaded-by"));
            return new AttachmentInfo(key[(key.LastIndexOf('/') + 1)..], Dec(Meta("filename")) is { Length: > 0 } fn ? fn : key, st.Size, st.ContentType, at, by.Length > 0 ? by : null);
        }
        catch (ObjectNotFoundException) { return null; }
    }

    public async Task<List<AttachmentInfo>> ListAsync(string prefix, CancellationToken ct)
    {
        var list = new List<AttachmentInfo>();
        await foreach (var item in client.ListObjectsEnumAsync(new ListObjectsArgs().WithBucket(bucket).WithPrefix(prefix + "/").WithRecursive(true), ct))
        {
            var info = await StatAsync(item.Key, ct);
            if (info is not null) list.Add(info);
        }
        return list.OrderByDescending(a => a.UploadedAt).ToList();
    }

    public async Task<(Stream Stream, AttachmentInfo Info)?> OpenAsync(string prefix, string id, CancellationToken ct)
    {
        var key = $"{prefix}/{id}";
        var info = await StatAsync(key, ct);
        if (info is null) return null;
        var ms = new MemoryStream();
        await client.GetObjectAsync(new GetObjectArgs().WithBucket(bucket).WithObject(key)
            .WithCallbackStream(async (s, c) => await s.CopyToAsync(ms, c)), ct);
        ms.Position = 0;
        return (ms, info);
    }

    public async Task<bool> DeleteAsync(string prefix, string id, CancellationToken ct)
    {
        var key = $"{prefix}/{id}";
        if (await StatAsync(key, ct) is null) return false;
        await client.RemoveObjectAsync(new RemoveObjectArgs().WithBucket(bucket).WithObject(key), ct);
        return true;
    }
}

/// <summary>
/// Picks MinIO when SAKA_MINIO_* is configured and reachable, otherwise the local filestore
/// (SAKA_FILESTORE_PATH, default {tmp}/saka-filestore). MinIO is re-probed every 5 minutes after a failure.
/// </summary>
public sealed class FileStoreProvider(ILogger<FileStoreProvider> logger)
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private IFileStore? _store;
    private DateTime _nextProbe = DateTime.MinValue;
    private string? _fallbackReason;

    public string? FallbackReason => _fallbackReason;

    private static LocalFileStore Local() =>
        new(Environment.GetEnvironmentVariable("SAKA_FILESTORE_PATH") is { Length: > 0 } p
            ? p
            : Path.Combine(Path.GetTempPath(), "saka-filestore"));

    public async Task<IFileStore> GetAsync(CancellationToken ct)
    {
        if (_store is MinioFileStore || (_store is not null && DateTime.UtcNow < _nextProbe)) return _store;
        await _gate.WaitAsync(ct);
        try
        {
            if (_store is MinioFileStore || (_store is not null && DateTime.UtcNow < _nextProbe)) return _store;

            var endpoint = Environment.GetEnvironmentVariable("SAKA_MINIO_ENDPOINT");
            if (string.IsNullOrWhiteSpace(endpoint))
            {
                _fallbackReason = "SAKA_MINIO_ENDPOINT belum diisi";
                _nextProbe = DateTime.MaxValue;
                return _store = Local();
            }

            var bucket = Environment.GetEnvironmentVariable("SAKA_MINIO_BUCKET") is { Length: > 0 } b ? b : "saka-attachments";
            var ssl = string.Equals(Environment.GetEnvironmentVariable("SAKA_MINIO_SSL"), "true", StringComparison.OrdinalIgnoreCase);
            var host = endpoint.Replace("https://", "").Replace("http://", "").TrimEnd('/');
            try
            {
                var client = new MinioClient()
                    .WithEndpoint(host)
                    .WithCredentials(Environment.GetEnvironmentVariable("SAKA_MINIO_ACCESS_KEY") ?? "", Environment.GetEnvironmentVariable("SAKA_MINIO_SECRET_KEY") ?? "")
                    .WithSSL(ssl || endpoint.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    .WithTimeout(5000)
                    .Build();
                var store = new MinioFileStore(client, bucket, host);
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                cts.CancelAfter(TimeSpan.FromSeconds(6));
                await store.EnsureBucketAsync(cts.Token);
                _fallbackReason = null;
                logger.LogInformation("Attachments: MinIO {Endpoint}/{Bucket}", host, bucket);
                return _store = store;
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                _fallbackReason = $"MinIO {host} tidak dapat dihubungi: {ex.Message}";
                _nextProbe = DateTime.UtcNow.AddMinutes(5);
                logger.LogWarning("Attachments: {Reason}. Memakai filestore lokal.", _fallbackReason);
                return _store = Local();
            }
        }
        finally
        {
            _gate.Release();
        }
    }
}
