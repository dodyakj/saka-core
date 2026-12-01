using System.Reflection;
using System.Text.Json;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;

namespace Saka.Core.Api.Plugins;

public sealed class PluginRegistry
{
    public List<ISakaModule> Modules { get; } = [];
    public bool PrimePluginLoaded => Modules.Any(m => m.RequiredEdition == SakaEdition.Prime);

    public static List<ISakaModule> DiscoverExternalPlugins(string pluginsDirectory)
    {
        var discovered = new List<ISakaModule>();
        if (string.IsNullOrWhiteSpace(pluginsDirectory) || !Directory.Exists(pluginsDirectory))
            return discovered;

        foreach (var dll in Directory.GetFiles(pluginsDirectory, "*.dll", SearchOption.AllDirectories))
        {
            var fileName = Path.GetFileName(dll);
            if (!fileName.StartsWith("Saka.Prime", StringComparison.OrdinalIgnoreCase) &&
                !fileName.StartsWith("Saka.Addon", StringComparison.OrdinalIgnoreCase))
                continue;

            try
            {
                var assembly = Assembly.LoadFrom(Path.GetFullPath(dll));
                var moduleTypes = assembly.GetTypes()
                    .Where(t => typeof(ISakaModule).IsAssignableFrom(t) && t is { IsInterface: false, IsAbstract: false });

                foreach (var type in moduleTypes)
                {
                    if (Activator.CreateInstance(type) is ISakaModule instance)
                    {
                        discovered.Add(instance);
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[SAKA Plugin Loader] Gagal memuat plugin '{fileName}': {ex.Message}");
            }
        }

        return discovered;
    }

    public static IReadOnlyList<AddonManifest> DiscoverAddonManifests(IEnumerable<string> addonDirectories)
    {
        var manifests = new List<AddonManifest>();
        var opts = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };

        foreach (var dir in addonDirectories)
        {
            if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) continue;
            foreach (var file in Directory.GetFiles(dir, "saka-addon.json", SearchOption.AllDirectories))
            {
                try
                {
                    var manifest = JsonSerializer.Deserialize<AddonManifest>(File.ReadAllText(file), opts);
                    if (manifest is not null && !string.IsNullOrWhiteSpace(manifest.Id))
                        manifests.Add(manifest);
                }
                catch
                {
                    // Skip malformed manifest
                }
            }
        }

        return manifests
            .GroupBy(m => m.Id, StringComparer.OrdinalIgnoreCase)
            .Select(g => g.First())
            .OrderBy(m => m.RequiredEdition)
            .ThenBy(m => m.Name)
            .ToList();
    }
}
