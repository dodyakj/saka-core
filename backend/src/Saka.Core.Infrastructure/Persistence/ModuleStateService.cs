using Microsoft.EntityFrameworkCore;
using Saka.SharedKernel.Modules;

namespace Saka.Core.Infrastructure.Persistence;

public sealed class ModuleStateService : IModuleStateService
{
    private readonly SakaDbContext _db;

    public ModuleStateService(SakaDbContext db) => _db = db;

    public async Task<bool> IsModuleInstalledAsync(Guid companyId, string moduleId, CancellationToken ct = default)
    {
        if (moduleId is "addons" or "settings")
            return true;

        var record = await _db.InstalledModules
            .FirstOrDefaultAsync(m => m.CompanyId == companyId && m.ModuleId == moduleId, ct);

        return record?.IsInstalled == true;
    }
}
