import React from "react";
import "./moderation-center.css";

type Report = {
  id: string;
  reporter_name: string;
  target_type: string;
  target_key: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
  review_notes?: string | null;
  moderator_name?: string | null;
  reviewed_at?: string | null;
};

type SellerVerification = {
  id: string;
  user_id: string;
  legal_name: string;
  phone: string;
  business_name: string;
  status: string;
  created_at: string;
  display_name: string;
};

type Props = {
  apiBase: string;
  signedIn: boolean;
  isModerator: boolean;
  accountId: string;
  onSignIn: () => void;
};

async function readJson(response: Response): Promise<any> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function ModerationCenter({ apiBase, signedIn, isModerator, accountId, onSignIn }: Props) {
  const accountIdRef = React.useRef(accountId);
  accountIdRef.current = accountId;
  const accountRevision = React.useRef(0);
  const [reports, setReports] = React.useState<Report[]>([]);
  const [sellers, setSellers] = React.useState<SellerVerification[]>([]);
  const [reportsError, setReportsError] = React.useState("");
  const [sellersError, setSellersError] = React.useState("");
  const [reportsLoading, setReportsLoading] = React.useState(false);
  const [sellersLoading, setSellersLoading] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<"reports" | "sellers">("reports");
  const [busyKey, setBusyKey] = React.useState("");
  const [reviewNotes, setReviewNotes] = React.useState<Record<string, string>>({});
  const [notice, setNotice] = React.useState("");

  const loadReports = React.useCallback(async (signal?: AbortSignal) => {
    if (!apiBase || !signedIn || !isModerator || !accountId) return;
    const requestAccountId = accountId;
    const revision = accountRevision.current;
    setReportsLoading(true);
    setReportsError("");
    try {
      const response = await fetch(apiBase + "/api/moderation/reports", { credentials: "include", cache: "no-store", signal });
      const data = await readJson(response);
      if (!signal?.aborted && revision === accountRevision.current && accountIdRef.current === requestAccountId) setReports(Array.isArray(data.reports) ? data.reports : []);
    } catch (error) {
      if (!signal?.aborted && revision === accountRevision.current && accountIdRef.current === requestAccountId) setReportsError(error instanceof Error ? error.message : "Could not load reports.");
    } finally {
      if (!signal?.aborted && revision === accountRevision.current && accountIdRef.current === requestAccountId) setReportsLoading(false);
    }
  }, [apiBase, signedIn, isModerator, accountId]);

  const loadSellers = React.useCallback(async (signal?: AbortSignal) => {
    if (!apiBase || !signedIn || !isModerator || !accountId) return;
    const requestAccountId = accountId;
    const revision = accountRevision.current;
    setSellersLoading(true);
    setSellersError("");
    try {
      const response = await fetch(apiBase + "/api/moderation/sellers", { credentials: "include", cache: "no-store", signal });
      const data = await readJson(response);
      if (!signal?.aborted && revision === accountRevision.current && accountIdRef.current === requestAccountId) setSellers(Array.isArray(data.verifications) ? data.verifications : []);
    } catch (error) {
      if (!signal?.aborted && revision === accountRevision.current && accountIdRef.current === requestAccountId) setSellersError(error instanceof Error ? error.message : "Could not load seller reviews.");
    } finally {
      if (!signal?.aborted && revision === accountRevision.current && accountIdRef.current === requestAccountId) setSellersLoading(false);
    }
  }, [apiBase, signedIn, isModerator, accountId]);

  const refresh = React.useCallback(async () => {
    await Promise.allSettled([loadReports(), loadSellers()]);
  }, [loadReports, loadSellers]);

  React.useLayoutEffect(() => {
    const revision = ++accountRevision.current;
    setReports([]);
    setSellers([]);
    setReportsError("");
    setSellersError("");
    setReportsLoading(false);
    setSellersLoading(false);
    setReviewNotes({});
    setNotice("");
    setBusyKey("");
    if (!signedIn || !isModerator || !accountId) return () => { accountRevision.current++; };
    const controller = new AbortController();
    void Promise.allSettled([loadReports(controller.signal), loadSellers(controller.signal)]);
    return () => {
      if (accountRevision.current === revision) accountRevision.current++;
      controller.abort();
    };
  }, [accountId, signedIn, isModerator, loadReports, loadSellers]);

  async function reviewReport(report: Report, status: "reviewed" | "resolved" | "dismissed") {
    const key = "report:" + report.id;
    const requestAccountId = accountId;
    const revision = accountRevision.current;
    setBusyKey(key);
    setNotice("");
    try {
      const response = await fetch(apiBase + "/api/moderation/reports", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reportId: report.id, status, notes: reviewNotes[report.id] || "" })
      });
      await readJson(response);
      if (revision !== accountRevision.current || accountIdRef.current !== requestAccountId) return;
      setNotice("Report " + status + ".");
      await loadReports();
    } catch (error) {
      if (revision === accountRevision.current && accountIdRef.current === requestAccountId) setNotice(error instanceof Error ? error.message : "The report could not be updated.");
    } finally {
      if (revision === accountRevision.current && accountIdRef.current === requestAccountId) setBusyKey("");
    }
  }

  async function reviewSeller(seller: SellerVerification, status: "approved" | "rejected") {
    const key = "seller:" + seller.id;
    const requestAccountId = accountId;
    const revision = accountRevision.current;
    setBusyKey(key);
    setNotice("");
    try {
      const response = await fetch(apiBase + "/api/moderation/sellers/review", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verificationId: seller.id, status, note: reviewNotes[seller.id] || "" })
      });
      await readJson(response);
      if (revision !== accountRevision.current || accountIdRef.current !== requestAccountId) return;
      setNotice("Seller verification " + status + ".");
      await loadSellers();
    } catch (error) {
      if (revision === accountRevision.current && accountIdRef.current === requestAccountId) setNotice(error instanceof Error ? error.message : "The seller review could not be updated.");
    } finally {
      if (revision === accountRevision.current && accountIdRef.current === requestAccountId) setBusyKey("");
    }
  }

  return (
    <section className="directory-panel moderation-center" aria-labelledby="moderation-center-title">
      <header className="moderation-center-heading">
        <div>
          <span className="eyebrow">TRUST & SAFETY</span>
          <h2 id="moderation-center-title">Moderation center</h2>
          <p>Review member reports and seller verification requests. Decisions are recorded by the protected Testagram API.</p>
        </div>
        {signedIn && isModerator && <button type="button" className="moderation-refresh" onClick={() => void refresh()} disabled={reportsLoading || sellersLoading}>↻ Refresh queues</button>}
      </header>

      {!signedIn ? (
        <div className="moderation-access-state"><h3>Sign in to continue</h3><p>Moderator tools require an authenticated Testagram account.</p><button type="button" onClick={onSignIn}>Sign in</button></div>
      ) : !isModerator ? (
        <div className="moderation-access-state" role="alert"><h3>Moderator access required</h3><p>This workspace is restricted. Your account does not have moderator privileges.</p></div>
      ) : (
        <>
          <p className="moderation-scope-note">Resolving a report records the review decision. Content visibility changes are applied only to target types supported by the existing moderation workflow.</p>
          <div className="moderation-tabs" role="tablist" aria-label="Moderation queues">
            <button type="button" role="tab" aria-selected={activeTab === "reports"} className={activeTab === "reports" ? "active" : ""} onClick={() => setActiveTab("reports")}>Member reports <span>{reports.length}</span></button>
            <button type="button" role="tab" aria-selected={activeTab === "sellers"} className={activeTab === "sellers" ? "active" : ""} onClick={() => setActiveTab("sellers")}>Seller verification <span>{sellers.filter(item => item.status === "pending").length}</span></button>
          </div>
          {notice && <p className="moderation-notice" role="status" aria-live="polite">{notice}</p>}

          {activeTab === "reports" && (
            <section className="moderation-queue" role="tabpanel" aria-label="Member reports">
              <div className="moderation-queue-heading"><div><h3>Member reports</h3><p>Latest 200 reports, newest first.</p></div><span>{reports.length} total</span></div>
              {reportsLoading && <p className="moderation-loading" role="status">Loading reports…</p>}
              {reportsError && <div className="moderation-error" role="alert"><p>{reportsError}</p><button type="button" onClick={() => void loadReports()}>Retry reports</button></div>}
              {!reportsLoading && !reportsError && reports.length === 0 && <p className="moderation-empty">No reports are waiting in the queue.</p>}
              {reports.map(report => (
                <article className="moderation-item" key={report.id}>
                  <div className="moderation-item-top"><span className={"moderation-status status-" + report.status}>{report.status}</span><time>{formatDate(report.created_at)}</time></div>
                  <h4>{report.reason}</h4>
                  <p className="moderation-item-meta">{report.target_type} · Reported by {report.reporter_name}</p>
                  <p className="moderation-target-key">{report.target_key}</p>
                  {report.details && <p className="moderation-details">{report.details}</p>}
                  {report.review_notes && <p className="moderation-review-note">Previous review: {report.review_notes}</p>}
                  <label className="moderation-note-label">Moderator note
                    <textarea rows={2} maxLength={1000} value={reviewNotes[report.id] || ""} onChange={event => setReviewNotes(current => ({ ...current, [report.id]: event.currentTarget.value }))} placeholder="Optional context for the audit record" />
                  </label>
                  <div className="moderation-actions">
                    <button type="button" disabled={busyKey === "report:" + report.id} onClick={() => void reviewReport(report, "reviewed")}>Mark reviewed</button>
                    <button type="button" disabled={busyKey === "report:" + report.id} onClick={() => void reviewReport(report, "resolved")}>Resolve</button>
                    <button type="button" className="secondary" disabled={busyKey === "report:" + report.id} onClick={() => void reviewReport(report, "dismissed")}>Dismiss</button>
                  </div>
                </article>
              ))}
            </section>
          )}

          {activeTab === "sellers" && (
            <section className="moderation-queue" role="tabpanel" aria-label="Seller verification requests">
              <div className="moderation-queue-heading"><div><h3>Seller verification</h3><p>Review submitted business identity details.</p></div><span>{sellers.length} total</span></div>
              {sellersLoading && <p className="moderation-loading" role="status">Loading seller requests…</p>}
              {sellersError && <div className="moderation-error" role="alert"><p>{sellersError}</p><button type="button" onClick={() => void loadSellers()}>Retry seller requests</button></div>}
              {!sellersLoading && !sellersError && sellers.length === 0 && <p className="moderation-empty">No seller verification requests are waiting.</p>}
              {sellers.map(seller => (
                <article className="moderation-item" key={seller.id}>
                  <div className="moderation-item-top"><span className={"moderation-status status-" + seller.status}>{seller.status}</span><time>{formatDate(seller.created_at)}</time></div>
                  <h4>{seller.business_name || seller.display_name}</h4>
                  <p className="moderation-item-meta">Submitted by {seller.display_name}</p>
                  <dl className="moderation-seller-details"><div><dt>Legal name</dt><dd>{seller.legal_name}</dd></div><div><dt>Phone</dt><dd>{seller.phone}</dd></div></dl>
                  <label className="moderation-note-label">Review note
                    <textarea rows={2} maxLength={1000} value={reviewNotes[seller.id] || ""} onChange={event => setReviewNotes(current => ({ ...current, [seller.id]: event.currentTarget.value }))} placeholder="Optional reason for the decision" />
                  </label>
                  <div className="moderation-actions">
                    <button type="button" disabled={busyKey === "seller:" + seller.id || seller.status === "approved"} onClick={() => void reviewSeller(seller, "approved")}>Approve</button>
                    <button type="button" className="secondary" disabled={busyKey === "seller:" + seller.id || seller.status === "rejected"} onClick={() => void reviewSeller(seller, "rejected")}>Reject</button>
                  </div>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </section>
  );
}
