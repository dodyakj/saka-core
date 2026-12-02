namespace Saka.Modules.Accounting.Domain;

public enum JournalStatus { Draft, Posted, Reversed }

[Saka.SharedKernel.Orm.SakaModel("account.journal.entry", "Journal Entry", RecName = nameof(JournalNumber), Order = "PostingDate desc", ReadPermission = "accounting.journal.read", WritePermission = "accounting.journal.write")]
public class JournalEntry
{
    public Guid Id { get; private set; } = Guid.CreateVersion7();
    public Guid CompanyId { get; private set; }
    public Guid BranchId { get; private set; }
    public string JournalNumber { get; private set; } = string.Empty;
    public DateOnly PostingDate { get; private set; }
    public string? ReferenceDoc { get; private set; }
    public string? Description { get; private set; }
    public JournalStatus Status { get; private set; } = JournalStatus.Draft;
    public decimal TotalDebit { get; private set; }
    public decimal TotalCredit { get; private set; }
    public Guid CreatedBy { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; } = DateTimeOffset.UtcNow;

    private readonly List<JournalLine> _lines = new();
    public IReadOnlyCollection<JournalLine> Lines => _lines.AsReadOnly();

    private JournalEntry() { } // EF Core

    public JournalEntry(
        Guid companyId,
        Guid branchId,
        string journalNumber,
        DateOnly postingDate,
        string? referenceDoc,
        Guid? createdBy = null,
        string? description = null)
    {
        CompanyId = companyId;
        BranchId = branchId;
        JournalNumber = journalNumber;
        PostingDate = postingDate;
        ReferenceDoc = referenceDoc;
        CreatedBy = createdBy ?? Guid.Empty;
        Description = description;
    }

    public void AddLine(Guid accountId, decimal debit, decimal credit, string? description = null, Guid? partnerId = null)
    {
        if (Status != JournalStatus.Draft)
            throw new InvalidOperationException("Jurnal yang sudah di-posting tidak dapat diubah.");

        if (debit < 0 || credit < 0)
            throw new ArgumentException("Nilai Debit atau Credit tidak boleh negatif.");

        if (debit == 0 && credit == 0)
            throw new ArgumentException("Nilai Debit dan Credit tidak boleh keduanya nol.");

        _lines.Add(new JournalLine(Guid.CreateVersion7(), Id, accountId, debit, credit, description, partnerId));
        TotalDebit = _lines.Sum(x => x.Debit);
        TotalCredit = _lines.Sum(x => x.Credit);
    }

    public void Post()
    {
        if (_lines.Count == 0)
            throw new InvalidOperationException("Jurnal tidak memiliki baris transaksi.");

        TotalDebit = _lines.Sum(x => x.Debit);
        TotalCredit = _lines.Sum(x => x.Credit);

        if (TotalDebit != TotalCredit || TotalDebit <= 0)
            throw new InvalidOperationException($"Jurnal tidak seimbang! Debit: {TotalDebit}, Credit: {TotalCredit}");

        Status = JournalStatus.Posted;
    }

    /// <summary>Marks a posted entry as reversed (after its reversal entry was posted).</summary>
    public void MarkReversed()
    {
        if (Status == JournalStatus.Posted) Status = JournalStatus.Reversed;
    }
}

public sealed record JournalLine(
    Guid Id,
    Guid JournalEntryId,
    Guid AccountId,
    decimal Debit,
    decimal Credit,
    string? Description,
    Guid? PartnerId = null);
