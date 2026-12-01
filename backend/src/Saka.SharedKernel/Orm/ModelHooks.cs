namespace Saka.SharedKernel.Orm;

/*
 * Business hooks for a model — the C# model hooks (onchange / constrains / ondelete):
 *   recompute dependent values after a change → OnChange
 *   validation rules                          → ConstrainsAsync
 *   block / prepare deletion                  → BeforeUnlinkAsync
 *
 *   public sealed class PartnerHooks : ModelHooks<Partner>
 *   {
 *       public override string Model => "res.partner";
 *       public override async Task<IReadOnlyList<string>> ConstrainsAsync(Partner p, IQueryable<Partner> others, CancellationToken ct) =>
 *           others.Any(o => o.Id != p.Id && o.Code == p.Code) ? ["Kode partner harus unik."] : [];
 *   }
 * Register with services.AddSingleton<IModelHooks, PartnerHooks>().
 */
public interface IModelHooks
{
    string Model { get; }
    void OnChange(object record, IReadOnlySet<string> changedFields);
    Task<IReadOnlyList<string>> ConstrainsAsync(object record, object sameModelQuery, CancellationToken ct);
    Task<string?> BeforeUnlinkAsync(object record, CancellationToken ct);
}

public abstract class ModelHooks<T> : IModelHooks where T : class
{
    public abstract string Model { get; }

    /// <summary>Recompute dependent fields after values change (create/write).</summary>
    public virtual void OnChange(T record, IReadOnlySet<string> changedFields) { }

    /// <summary>Return validation errors; <paramref name="others"/> = same model, same company.</summary>
    public virtual Task<IReadOnlyList<string>> ConstrainsAsync(T record, IQueryable<T> others, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<string>>([]);

    /// <summary>Return an error message to block deletion.</summary>
    public virtual Task<string?> BeforeUnlinkAsync(T record, CancellationToken ct) => Task.FromResult<string?>(null);

    void IModelHooks.OnChange(object record, IReadOnlySet<string> changedFields) => OnChange((T)record, changedFields);
    Task<IReadOnlyList<string>> IModelHooks.ConstrainsAsync(object record, object q, CancellationToken ct) => ConstrainsAsync((T)record, (IQueryable<T>)q, ct);
    Task<string?> IModelHooks.BeforeUnlinkAsync(object record, CancellationToken ct) => BeforeUnlinkAsync((T)record, ct);
}
