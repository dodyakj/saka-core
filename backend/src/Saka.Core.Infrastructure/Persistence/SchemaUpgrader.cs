using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace Saka.Core.Infrastructure.Persistence;

/// <summary>
/// Odoo "-u module"-style additive schema upgrade for databases created with EnsureCreated:
/// creates missing tables (with their indexes/FKs) and adds missing columns.
/// Never drops or alters existing objects. Works for SQLite and PostgreSQL via EF's own SQL generator.
/// </summary>
public static class SchemaUpgrader
{
    public sealed record Result(List<string> CreatedTables, List<string> AddedColumns);

    public static async Task<Result> UpgradeAsync(DbContext db, CancellationToken ct = default)
    {
        var result = new Result([], []);
        var model = db.GetService<IDesignTimeModel>().Model;
        var ops = db.GetService<IMigrationsModelDiffer>().GetDifferences(null, model.GetRelationalModel());

        var conn = db.Database.GetDbConnection();
        var opened = conn.State != ConnectionState.Open;
        if (opened) await conn.OpenAsync(ct);
        try
        {
            var sqlite = db.Database.IsSqlite();
            var existing = await ExistingColumnsAsync(conn, sqlite, ct);
            static string Key(string? schema, string table) => $"{schema ?? ""}.{table}".ToLowerInvariant();

            var newTables = new HashSet<string>();
            var plan = new List<MigrationOperation>();
            foreach (var op in ops)
            {
                switch (op)
                {
                    case EnsureSchemaOperation:
                        if (!sqlite) plan.Add(op);
                        break;
                    case CreateTableOperation t when !existing.ContainsKey(Key(t.Schema, t.Name)):
                        newTables.Add(Key(t.Schema, t.Name));
                        result.CreatedTables.Add(t.Schema is null ? t.Name : $"{t.Schema}.{t.Name}");
                        plan.Add(op);
                        break;
                    case CreateTableOperation t:
                        var cols = existing[Key(t.Schema, t.Name)];
                        foreach (var c in t.Columns.Where(c => !cols.Contains(c.Name.ToLowerInvariant())))
                        {
                            var add = new AddColumnOperation
                            {
                                Schema = t.Schema, Table = t.Name, Name = c.Name, ClrType = c.ClrType, ColumnType = c.ColumnType,
                                IsNullable = c.IsNullable, DefaultValue = c.DefaultValue, DefaultValueSql = c.DefaultValueSql,
                                MaxLength = c.MaxLength, Precision = c.Precision, Scale = c.Scale, IsUnicode = c.IsUnicode
                            };
                            // NOT NULL column on a table with rows needs a default → use the entity's initializer value
                            if (!c.IsNullable && c.DefaultValue is null && c.DefaultValueSql is null)
                                add.DefaultValue = InitializerDefault(model, t.Schema, t.Name, c.Name, c.ClrType);
                            result.AddedColumns.Add($"{t.Name}.{c.Name}");
                            plan.Add(add);
                        }
                        break;
                    case CreateIndexOperation i when newTables.Contains(Key(i.Schema, i.Table)):
                        plan.Add(op);
                        break;
                    case AddForeignKeyOperation f when newTables.Contains(Key(f.Schema, f.Table)):
                        plan.Add(op);
                        break;
                }
            }
            if (plan.Count == 0 || plan.All(p => p is EnsureSchemaOperation)) return result;

            var commands = db.GetService<IMigrationsSqlGenerator>().Generate(plan, model);
            foreach (var cmd in commands)
            {
                await using var c = conn.CreateCommand();
                c.CommandText = cmd.CommandText;
                await c.ExecuteNonQueryAsync(ct);
            }
            return result;
        }
        finally
        {
            if (opened) await conn.CloseAsync();
        }
    }

    private static object InitializerDefault(IModel model, string? schema, string table, string column, Type clrType)
    {
        foreach (var et in model.GetEntityTypes())
        {
            if (!string.Equals(et.GetTableName(), table, StringComparison.OrdinalIgnoreCase) || et.GetSchema() != schema) continue;
            var storeId = StoreObjectIdentifier.Table(table, schema);
            var prop = et.GetProperties().FirstOrDefault(p => p.GetColumnName(storeId) == column);
            if (prop?.PropertyInfo is null || et.ClrType.GetConstructor(Type.EmptyTypes) is null) break;
            var value = prop.PropertyInfo.GetValue(Activator.CreateInstance(et.ClrType));
            if (value is not null) return value;
        }
        var t = Nullable.GetUnderlyingType(clrType) ?? clrType;
        return t == typeof(string) ? "" : t.IsValueType ? Activator.CreateInstance(t)! : "";
    }

    private static async Task<Dictionary<string, HashSet<string>>> ExistingColumnsAsync(DbConnection conn, bool sqlite, CancellationToken ct)
    {
        var map = new Dictionary<string, HashSet<string>>();
        await using var cmd = conn.CreateCommand();
        if (sqlite)
        {
            cmd.CommandText = "SELECT m.name, p.name FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table'";
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                Add(map, "." + r.GetString(0).ToLowerInvariant(), r.GetString(1));
        }
        else
        {
            cmd.CommandText = "SELECT table_schema, table_name, column_name FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema')";
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                Add(map, $"{r.GetString(0)}.{r.GetString(1)}".ToLowerInvariant(), r.GetString(2));
                if (r.GetString(0) == "public") Add(map, "." + r.GetString(1).ToLowerInvariant(), r.GetString(2));
            }
        }
        return map;

        static void Add(Dictionary<string, HashSet<string>> m, string table, string col)
        {
            if (!m.TryGetValue(table, out var set)) m[table] = set = [];
            set.Add(col.ToLowerInvariant());
        }
    }
}
