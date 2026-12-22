import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  Receipt,
  Users,
  Plus,
  Upload,
  X,
  ChevronDown,
  ChevronUp,
  UserMinus,
  UserPlus,
  ShoppingCart,
  Check,
  Pencil,
  Trash2,
  RefreshCw,
  Copy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { BrandIcon, BrandWordmark } from '../components/BrandLogo.jsx';
import { api } from '../api/client.js';

const AVATAR_COLORS = [
  'avatar-gradient--indigo',
  'avatar-gradient--emerald',
  'avatar-gradient--rose',
  'avatar-gradient--amber',
  'avatar-gradient--blue',
  'avatar-gradient--purple',
];

function getAvatarColor(str) {
  const sum = (str || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function formatMoney(value) {
  return `$${Number(value).toFixed(2)}`;
}

function getInitial(name) {
  return (name || '?').charAt(0).toUpperCase();
}

function formatDisplayName(name) {
  const cleaned = String(name || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  const parts = cleaned.split(' ');
  const first = parts[0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  if (first && last) return `${first} ${last.charAt(0)}.`;
  return first || cleaned;
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function createClientId() {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function logReceiptOcr(stage, details = {}) {
  console.log(`[receipt-ocr] ${stage}`, details);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read receipt image.'));
    reader.readAsDataURL(file);
  });
}

// Vercel rejects function request bodies over 4.5 MB, so keep the base64 payload well under that.
const RECEIPT_MAX_DIMENSION = 2000;
const RECEIPT_MAX_DATA_URL_LENGTH = 3_500_000;

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode receipt image.'));
    };
    img.src = url;
  });
}

/** Downscale and re-encode as JPEG so the upload fits Vercel's request size limit. */
async function prepareReceiptImageDataUrl(file) {
  let img;
  try {
    img = await loadImageElement(file);
  } catch {
    // Browser can't decode this format (e.g. HEIC outside Safari); send the original.
    return readFileAsDataUrl(file);
  }

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  let scale = Math.min(1, RECEIPT_MAX_DIMENSION / Math.max(width, height));
  let quality = 0.85;
  let dataUrl = '';

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= RECEIPT_MAX_DATA_URL_LENGTH) break;
    if (quality > 0.6) quality -= 0.1;
    else scale *= 0.8;
  }

  return dataUrl;
}

/*
Legacy browser OCR path kept for reference.

const TESSERACT_CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
let tesseractLoaderPromise = null;

function loadTesseractBrowser() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('OCR is only available in browser environments.'));
  }
  if (window.Tesseract?.recognize) {
    return Promise.resolve(window.Tesseract);
  }
  if (!tesseractLoaderPromise) {
    tesseractLoaderPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${TESSERACT_CDN_URL}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(window.Tesseract), { once: true });
        existing.addEventListener('error', () => reject(new Error('Failed to load OCR engine.')), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = TESSERACT_CDN_URL;
      script.async = true;
      script.onload = () => {
        if (window.Tesseract?.recognize) resolve(window.Tesseract);
        else reject(new Error('OCR engine loaded but unavailable.'));
      };
      script.onerror = () => reject(new Error('Failed to load OCR engine.'));
      document.head.appendChild(script);
    }).catch((err) => {
      tesseractLoaderPromise = null;
      throw err;
    });
  }
  return tesseractLoaderPromise;
}

function formatOcrStatusMessage(msg) {
  const rawStatus = String(msg?.status || 'processing')
    .replace(/_/g, ' ')
    .trim();
  const status = rawStatus ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1) : 'Processing';
  const pct = typeof msg?.progress === 'number' ? Math.max(0, Math.min(100, Math.round(msg.progress * 100))) : null;
  return pct === null ? `${status}...` : `${status} ${pct}%`;
}

async function extractTextWithBrowserOcr(file, onProgress) {
  const tesseract = await loadTesseractBrowser();
  const result = await tesseract.recognize(file, 'eng', {
    logger: (msg) => {
      if (typeof onProgress === 'function') onProgress(msg);
    }
  });
  return String(result?.data?.text || '');
}
*/

function normalizeAmount(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100) / 100;
}

function isSupportedReceiptImageFile(file) {
  if (!file) return false;
  const mime = String(file.type || '').toLowerCase().trim();
  if (mime.startsWith('image/')) return true;
  const name = String(file.name || '').toLowerCase();
  return /\.(jpg|jpeg|png|webp|heic|heif)$/i.test(name);
}

/** Per-person breakdown: what each person owes and for which items (item name + their share). */
function buildBreakdown(items) {
  const breakdown = {};
  if (!items || !Array.isArray(items)) return breakdown;
  items.forEach((item) => {
    const amount = Number(item.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !item.splitBetween?.length) return;
    const share = amount / item.splitBetween.length;
    item.splitBetween.forEach((userId) => {
      const key = typeof userId === 'object' && userId?.toString ? userId.toString() : String(userId);
      if (!breakdown[key]) breakdown[key] = [];
      breakdown[key].push({ name: item.name, share });
    });
  });
  return breakdown;
}

/** Plain-text itemized split for pasting into Splitwise (or a group chat). */
function buildSplitText(bill) {
  const names = bill.memberNames || {};
  const breakdown = buildBreakdown(bill.items);
  const lines = [`${bill.billName} - ${formatMoney(bill.totalAmount)}`];
  Object.keys(bill.totals || {}).forEach((userId) => {
    lines.push('', `${formatDisplayName(names[userId]) || userId}: ${formatMoney(bill.totals[userId] ?? 0)}`);
    (breakdown[userId] || []).forEach((e) => lines.push(`  - ${e.name}: ${formatMoney(e.share)}`));
  });
  return lines.join('\n');
}

function SavedBillCard({ bill, canEdit, onEdit, onDelete, deleting }) {
  const [expandedUserIds, setExpandedUserIds] = useState(() => new Set());
  const [copied, setCopied] = useState(false);
  const names = bill.memberNames || {};
  const totalKeys = bill.totals ? Object.keys(bill.totals) : [];
  const breakdown = buildBreakdown(bill.items);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildSplitText(bill));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      alert('Could not copy to clipboard.');
    }
  }

  function toggleExpanded(userId) {
    setExpandedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  return (
    <motion.article
      className="bill-card"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="bill-card-header">
        <div>
          <div className="bill-card-title">{bill.billName}</div>
          <div className="bill-card-date">{formatDate(bill.createdAt)}</div>
        </div>
          <div style={{ textAlign: 'right', display: 'flex', gap: 12, alignItems: 'center' }}>
            <div>
              <div className="bill-card-total-label">Total</div>
              <div className="bill-card-total-value">{formatMoney(bill.totalAmount)}</div>
            </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-button"
              onClick={handleCopy}
              title={copied ? 'Copied!' : 'Copy itemized split'}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
            {canEdit && (
              <>
                <button type="button" className="icon-button" onClick={onEdit} title="Edit bill">
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button--danger"
                  onClick={onDelete}
                  disabled={deleting}
                  title="Delete bill"
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="bill-card-body">
        {bill?.splitwiseSync?.status && (
          <div className="bill-sync-note" style={{ marginBottom: 12, color: 'var(--text-muted-2)', fontSize: '0.8rem' }}>
            Splitwise sync: <strong style={{ color: 'var(--text)' }}>{bill.splitwiseSync.status}</strong>
            {bill?.splitwiseSync?.expenseId ? ` (expense #${bill.splitwiseSync.expenseId})` : ''}
            {bill?.splitwiseSync?.error ? ` - ${bill.splitwiseSync.error}` : ''}
          </div>
        )}
        {totalKeys.map((userId) => {
          const total = bill.totals[userId] ?? 0;
          const itemsForPerson = breakdown[userId] || [];
          const isExpanded = expandedUserIds.has(userId);
          const hasBreakdown = itemsForPerson.length > 0;
          return (
            <div key={userId} className="bill-member-row">
              <button
                type="button"
                className="bill-member-toggle"
                onClick={() => toggleExpanded(userId)}
                aria-expanded={hasBreakdown ? isExpanded : undefined}
              >
                <span className={`avatar-gradient ${getAvatarColor(userId)}`}>
                  {getInitial(names[userId])}
                </span>
                <span className="member-name bill-member-name">
                  {formatDisplayName(names[userId]) || userId}
                </span>
                <span className="bill-member-amount">{formatMoney(total)}</span>
                {hasBreakdown && (
                  <span className="bill-member-chevron">
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </span>
                )}
              </button>
              {hasBreakdown && isExpanded && (
                <div className="bill-breakdown">
                  {itemsForPerson.map((e, i) => (
                    <div key={i} className="bill-breakdown-item">
                      <span>{e.name}</span>
                      <span>{formatMoney(e.share)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </motion.article>
  );
}

export default function HouseholdPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [household, setHousehold] = useState(null);
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [showNewBill, setShowNewBill] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [editingBillId, setEditingBillId] = useState(null);
  const [deletingBillId, setDeletingBillId] = useState(null);
  const [syncingSplitwise, setSyncingSplitwise] = useState(false);
  const [syncSummary, setSyncSummary] = useState('');

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.get(`/households/${id}`), api.get(`/households/${id}/bills`).catch(() => [])])
      .then(([h, b]) => {
        if (!cancelled) {
          setHousehold(h);
          setBills(Array.isArray(b) ? b : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          if (err.status === 401) logout();
          else setError(err.data?.error || err.message);
          if (err.status === 404 || err.status === 403) navigate('/', { replace: true });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [id, navigate]);

  async function addMember(e) {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    setError('');
    setAddingMember(true);
    try {
      const updated = await api.post(`/households/${id}/members`, { email: memberEmail.trim() });
      setHousehold(updated);
      setMemberEmail('');
      setShowMembers(true);
    } catch (err) {
      setError(err.data?.error || err.message);
    } finally {
      setAddingMember(false);
    }
  }

  function removeMember(memberUserId) {
    if (!household || household.ownerId !== user?.id) return;
    if (!confirm('Remove this member from the household?')) return;
    api
      .delete(`/households/${id}/members/${memberUserId}`)
      .then(setHousehold)
      .catch((err) => setError(err.data?.error || err.message));
  }

  async function refreshBills() {
    const data = await api.get(`/households/${id}/bills`).catch(() => []);
    setBills(Array.isArray(data) ? data : []);
  }

  async function deleteBill(billId) {
    if (!confirm('Delete this bill? This will only remove it in SplitEasier.')) return;
    setError('');
    setDeletingBillId(billId);
    try {
      const resp = await api.delete(`/households/${id}/bills/${billId}`);
      if (resp?.warning) setError(resp.warning);
      await refreshBills();
      if (editingBillId === billId) setEditingBillId(null);
    } catch (err) {
      setError(err.data?.error || err.message);
    } finally {
      setDeletingBillId(null);
    }
  }

  async function syncSplitwiseExpenses() {
    if (!household?.splitwiseGroupId || syncingSplitwise) return;
    setError('');
    setSyncSummary('');
    setSyncingSplitwise(true);
    try {
      const resp = await api.post(`/households/${id}/sync-splitwise`, {});
      await refreshBills();
      const summary = resp?.summary || {};
      const parts = [
        `${summary.created ?? 0} created`,
        `${summary.updated ?? 0} updated`,
        `${summary.deleted ?? 0} deleted`,
        `${summary.conflicts ?? 0} conflicts`,
      ];
      setSyncSummary(`Splitwise sync complete: ${parts.join(', ')}.`);
    } catch (err) {
      setError(err.data?.error || err.message);
    } finally {
      setSyncingSplitwise(false);
    }
  }

  if (loading) {
    return (
      <div className="page-dark auth-page">
        <p className="welcome-sub">Loading…</p>
      </div>
    );
  }
  if (!household) return null;

  const isOwner = household.ownerId === user?.id;
  const members = household.members || [];

  return (
    <div className="page-dark">
      <div className="page-orbs">
        <div className="page-orb page-orb--indigo" style={{ width: 300, height: 300, filter: 'blur(80px)', opacity: 0.25 }} />
        <div className="page-orb page-orb--violet" style={{ width: 250, height: 250, bottom: 0, right: 0, filter: 'blur(60px)', opacity: 0.25 }} />
      </div>

      <div className="page-content app-shell">
        <header className="header-bar">
          <div className="header-inner household-header-inner">
            <Link to="/dashboard" className="header-back household-header-back">
              <ChevronLeft size={22} strokeWidth={2.25} />
              <span className="hidden-sm">Dashboard</span>
            </Link>
            <Link to="/dashboard" className="header-logo household-header-logo">
              <div className="header-logo-icon" style={{ width: 24, height: 24 }}>
                <BrandIcon />
              </div>
              <BrandWordmark className="header-logo-text" style={{ fontSize: '0.875rem' }} />
            </Link>
          </div>
        </header>

        <main className="app-main">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="household-summary"
          >
            <h1 className="welcome-title">{household.name}</h1>
            <div className="household-card-meta" style={{ marginTop: 4 }}>
              <Users size={14} />
              <span>
                {members.length} member{members.length === 1 ? '' : 's'}
              </span>
              {bills.length > 0 && (
                <>
                  <span style={{ opacity: 0.2 }}>·</span>
                  <Receipt size={14} />
                  <span>{bills.length} bill{bills.length === 1 ? '' : 's'}</span>
                </>
              )}
            </div>
            {household.splitwiseGroupId && (
              <div className="household-card-meta" style={{ marginTop: 8 }}>
                <span>Linked Splitwise group: {household.splitwiseGroupName || household.splitwiseGroupId}</span>
              </div>
            )}
          </motion.div>

          <div className="household-sections">
            {/* Members */}
            <section className="members-section">
              <button
                type="button"
                className="section-card-toggle"
                onClick={() => setShowMembers((prev) => !prev)}
                aria-expanded={showMembers}
              >
                <span className="section-card-toggle-label">Members</span>
                <span className="section-card-toggle-meta">
                  {members.length} member{members.length === 1 ? '' : 's'}
                </span>
                {showMembers ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>

              <AnimatePresence initial={false}>
                {showMembers && (
                  <motion.div
                    key="members-panel"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="section-card-panel"
                  >
                    <div className="members-card">
                      <ul className="members-list">
                        {members.map((m, i) => (
                          <motion.li
                            key={m.id}
                            className="member-row"
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: i * 0.04 }}
                          >
                            <span className={`avatar-gradient ${getAvatarColor(m.id)}`}>
                              {getInitial(m.name)}
                            </span>
                            <div className="member-info">
                              <div className="member-name">
                                {formatDisplayName(m.name)}
                                {m.id === household.ownerId && <span className="badge-owner">owner</span>}
                                {m.id === user?.id && m.id !== household.ownerId && <span className="badge-you">you</span>}
                              </div>
                              <div className="member-email">{m.email}</div>
                            </div>
                            {isOwner && m.id !== user?.id && (
                              <button
                                type="button"
                                className="icon-button icon-button--danger"
                                onClick={() => removeMember(m.id)}
                                title="Remove member"
                              >
                                <UserMinus size={16} />
                              </button>
                            )}
                          </motion.li>
                        ))}
                      </ul>
                      {isOwner && (
                        <div className="add-member-footer">
                          {error && <div className="alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                          <form onSubmit={addMember} className="add-member-form">
                            <div style={{ position: 'relative', flex: 1 }}>
                              <UserPlus
                                size={16}
                                className="member-add-icon"
                              />
                              <input
                                type="email"
                                value={memberEmail}
                                onChange={(e) => { setMemberEmail(e.target.value); setError(''); }}
                                placeholder="Add member by email"
                                className="input-glass"
                                style={{ paddingLeft: 40, minHeight: 40, fontSize: '0.875rem' }}
                              />
                            </div>
                            <button
                              type="submit"
                              className="btn-add-member"
                              disabled={addingMember || !memberEmail.trim()}
                            >
                              {addingMember ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> : 'Add'}
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* Bills */}
            <section className="bills-section">
              <div className="section-header">
                <h2 className="section-label">Bills</h2>
                <div className="section-actions">
                  {household.splitwiseGroupId && (
                    <button
                      type="button"
                      className="btn-sm-primary"
                      onClick={syncSplitwiseExpenses}
                      disabled={syncingSplitwise}
                    >
                      <RefreshCw size={14} />
                      {syncingSplitwise ? 'Syncing…' : 'Sync Splitwise'}
                    </button>
                  )}
                  {!showNewBill && (
                    <button
                      type="button"
                      className="btn-sm-primary"
                      onClick={() => setShowNewBill(true)}
                    >
                      <Plus size={14} />
                      New bill
                    </button>
                  )}
                </div>
              </div>
              {syncSummary && (
                <p className="welcome-sub" style={{ marginTop: 8, marginBottom: 0, fontSize: '0.8rem' }}>{syncSummary}</p>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <AnimatePresence>
                  {showNewBill && (
                    <NewBillForm
                      key="new-bill"
                      householdId={id}
                      members={members}
                      onSaved={() => {
                        setShowNewBill(false);
                        refreshBills();
                      }}
                      onCancel={() => setShowNewBill(false)}
                    />
                  )}
                </AnimatePresence>

                {bills.map((bill) => (
                  editingBillId === bill.id ? (
                    <NewBillForm
                      key={`edit-${bill.id}`}
                      householdId={id}
                      members={members}
                      initialBill={bill}
                      mode="edit"
                      onSaved={() => {
                        setEditingBillId(null);
                        refreshBills();
                      }}
                      onCancel={() => setEditingBillId(null)}
                    />
                  ) : (
                    <SavedBillCard
                      key={bill.id}
                      bill={bill}
                      canEdit={bill.createdBy === user?.id}
                      deleting={deletingBillId === bill.id}
                      onEdit={() => {
                        setShowNewBill(false);
                        setEditingBillId(bill.id);
                      }}
                      onDelete={() => deleteBill(bill.id)}
                    />
                  )
                ))}

                {bills.length === 0 && !showNewBill && (
                  <div className="empty-state" style={{ padding: 48 }}>
                    <div className="empty-state-icon" style={{ width: 48, height: 48 }}>
                      <Receipt size={20} />
                    </div>
                    <p className="empty-state-title">No bills yet</p>
                    <p className="empty-state-sub">Create your first bill to start splitting</p>
                  </div>
                )}
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}

function NewBillForm({ householdId, members, onSaved, onCancel, initialBill = null, mode = 'create' }) {
  const cardRef = useRef(null);
  const billNameInputRef = useRef(null);
  const [billName, setBillName] = useState(initialBill?.billName || '');
  const [itemForm, setItemForm] = useState({ name: '', amount: '', quantity: 1, splitBetween: [] });
  const [items, setItems] = useState(
    (initialBill?.items || []).map((i) => ({
      id: i.id || createClientId(),
      name: i.name,
      amount: Number(i.amount),
      splitBetween: (i.splitBetween || []).map((id) => (typeof id === 'string' ? id : id.toString()))
    }))
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrMessage, setOcrMessage] = useState('');
  const [showManualItemForm, setShowManualItemForm] = useState(true);

  function revealBillNameInput(behavior = 'smooth') {
    const target = billNameInputRef.current || cardRef.current;
    if (!target) return;
    target.scrollIntoView({ behavior, block: 'center', inline: 'nearest' });
  }

  useEffect(() => {
    let rafId = 0;

    rafId = window.requestAnimationFrame(() => {
      revealBillNameInput('smooth');
    });

    const viewport = window.visualViewport;
    const handleViewportResize = () => {
      if (document.activeElement === billNameInputRef.current) {
        revealBillNameInput('auto');
      }
    };
    viewport?.addEventListener('resize', handleViewportResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      viewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  function toggleMember(userId) {
    setItemForm((c) => {
      const inList = c.splitBetween.includes(userId);
      const splitBetween = inList ? c.splitBetween.filter((id) => id !== userId) : [...c.splitBetween, userId];
      return { ...c, splitBetween };
    });
  }

  function addItem() {
    const unitPrice = normalizeAmount(itemForm.amount);
    const quantity = Number(itemForm.quantity) || 1;
    const amount = normalizeAmount(unitPrice * quantity);
    if (!itemForm.name.trim()) {
      setError('Item name is required.');
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      setError('Price must be greater than 0.');
      return;
    }
    if (itemForm.splitBetween.length === 0) {
      setError('Pick at least one person to split with.');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        id: createClientId(),
        name: itemForm.name.trim(),
        amount,
        unitPrice,
        quantity,
        splitBetween: [...itemForm.splitBetween]
      }
    ]);
    setItemForm({ name: '', amount: '', quantity: 1, splitBetween: [] });
    setError('');
  }

  function updateItem(itemId, patch) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const updated = { ...item, ...patch };
        // Recompute amount when quantity or unitPrice changes
        if ('quantity' in patch || 'unitPrice' in patch) {
          const qty = Number(updated.quantity) || 1;
          const up = Number(updated.unitPrice) || 0;
          updated.amount = normalizeAmount(qty * up);
        }
        return updated;
      })
    );
  }

  function toggleItemMember(itemId, userId) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const inList = item.splitBetween.includes(userId);
        const splitBetween = inList
          ? item.splitBetween.filter((id) => id !== userId)
          : [...item.splitBetween, userId];
        return { ...item, splitBetween };
      })
    );
  }

  function removeItem(itemId) {
    setItems((prev) => prev.filter((i) => i.id !== itemId));
  }

  async function importFromReceiptFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || ocrLoading) return;

    logReceiptOcr('upload:selected', {
      name: file.name || '',
      type: file.type || '',
      size: file.size || 0
    });

    if (!isSupportedReceiptImageFile(file)) {
      logReceiptOcr('upload:unsupported-file', {
        name: file.name || '',
        type: file.type || ''
      });
      setError('Please upload an image receipt (JPG, PNG, WEBP, HEIC).');
      return;
    }

    const maxSize = 6 * 1024 * 1024;
    if (file.size > maxSize) {
      logReceiptOcr('upload:file-too-large', {
        name: file.name || '',
        size: file.size || 0,
        maxSize
      });
      setError('Image is too large. Max size is 6MB.');
      return;
    }

    setOcrMessage('');
    setError('');
    setOcrLoading(true);

    try {
      // Legacy OCR-first flow intentionally disabled in favor of direct Gemini image input.
      // setOcrMessage('Loading OCR engine...');
      // const ocrText = await extractTextWithBrowserOcr(file, (msg) => {
      //   setOcrMessage(formatOcrStatusMessage(msg));
      // });
      // const extracted = await api.post(`/households/${householdId}/bills/ocr`, {
      //   ocrText,
      //   fileName: file.name
      // });

      setOcrMessage('Preparing receipt image...');
      const imageDataUrl = await prepareReceiptImageDataUrl(file);
      const uploadMimeType = imageDataUrl.match(/^data:([^;]+);base64,/i)?.[1] || file.type || '';
      logReceiptOcr('upload:image-ready', {
        fileName: file.name || '',
        mimeType: uploadMimeType,
        originalBytes: file.size,
        dataUrlLength: imageDataUrl.length
      });

      setOcrMessage('Sending receipt to AI...');
      const extracted = await api.post(`/households/${householdId}/bills/ocr`, {
        imageDataUrl,
        mimeType: uploadMimeType,
        fileName: file.name
      });
      logReceiptOcr('ai:response', {
        fileName: file.name || '',
        itemCount: Array.isArray(extracted?.items) ? extracted.items.length : 0,
        billName: extracted?.billName || ''
      });

      const splitBetween = members.map((m) => m.id);
      const parsedItems = (extracted?.items || [])
        .map((item) => {
          const unitPrice = normalizeAmount(item?.unitPrice);
          const quantity = Number(item?.quantity) || 1;
          const amount = normalizeAmount(item?.amount) || normalizeAmount(unitPrice * quantity);
          return {
            id: createClientId(),
            name: String(item?.name || '').trim() || 'Item',
            amount,
            unitPrice: unitPrice || amount,
            quantity,
            splitBetween: [...splitBetween]
          };
        })
        .filter((item) => item.name && Number.isFinite(item.amount) && item.amount > 0);

      if (!parsedItems.length) {
        logReceiptOcr('ai:no-items-detected', {
          fileName: file.name || '',
          extractedItems: extracted?.items?.length || 0
        });
        setError('No receipt items were detected. Try a clearer image.');
        return;
      }

      logReceiptOcr('ai:success', {
        fileName: file.name || '',
        parsedItems: parsedItems.length
      });
      setItems((prev) => [...prev, ...parsedItems]);
      setShowManualItemForm(false);
      if (!billName.trim() && extracted?.billName) {
        setBillName(String(extracted.billName).trim());
      }
      setOcrMessage(`Imported ${parsedItems.length} item${parsedItems.length === 1 ? '' : 's'} from ${file.name}.`);
    } catch (err) {
      console.error('[receipt-ocr] upload:failed', {
        fileName: file?.name || '',
        message: err?.message,
        status: err?.status,
        data: err?.data
      });
      setOcrMessage('');
      setError(err.data?.error || err.message || 'Failed to scan receipt.');
    } finally {
      setOcrLoading(false);
    }
  }

  function buildTotals() {
    const totals = {};
    members.forEach((m) => (totals[m.id] = 0));
    items.forEach((item) => {
      const up = Number(item.unitPrice);
      const qty = Number(item.quantity) || 1;
      const amount = Number.isFinite(up) && up > 0 ? normalizeAmount(up * qty) : normalizeAmount(item.amount);
      if (amount <= 0 || item.splitBetween.length === 0) return;
      const share = amount / item.splitBetween.length;
      item.splitBetween.forEach((userId) => {
        totals[userId] = (totals[userId] ?? 0) + share;
      });
    });
    return totals;
  }

  async function finalize() {
    if (!billName.trim()) {
      setError('Bill name is required.');
      return;
    }
    if (items.length === 0) {
      setError('Add at least one item.');
      return;
    }

    const allowedMemberIds = new Set(members.map((m) => m.id));
    const normalizedItems = items.map((item) => {
      const qty = Number(item.quantity) || 1;
      const up = Number(item.unitPrice);
      const amount = Number.isFinite(up) && up > 0 ? normalizeAmount(up * qty) : normalizeAmount(item.amount);
      return {
        id: item.id || createClientId(),
        name: item.name?.trim() || '',
        amount,
        quantity: qty,
        unitPrice: Number.isFinite(up) && up > 0 ? normalizeAmount(up) : amount,
        splitBetween: [...new Set((item.splitBetween || []).filter((id) => allowedMemberIds.has(id)))]
      };
    });

    const invalidNameIndex = normalizedItems.findIndex((item) => !item.name);
    if (invalidNameIndex >= 0) {
      setError(`Item ${invalidNameIndex + 1} needs a name.`);
      return;
    }
    const invalidAmountIndex = normalizedItems.findIndex((item) => item.amount <= 0);
    if (invalidAmountIndex >= 0) {
      setError(`Item ${invalidAmountIndex + 1} has an invalid amount.`);
      return;
    }
    const missingPeopleIndex = normalizedItems.findIndex((item) => item.splitBetween.length === 0);
    if (missingPeopleIndex >= 0) {
      setError(`Pick at least one person for item ${missingPeopleIndex + 1}.`);
      return;
    }

    setError('');
    setSaving(true);
    try {
      const payload = {
        billName: billName.trim(),
        items: normalizedItems
      };
      if (mode === 'edit' && initialBill?.id) {
        await api.patch(`/households/${householdId}/bills/${initialBill.id}`, payload);
      } else {
        await api.post(`/households/${householdId}/bills`, payload);
      }
      onSaved();
    } catch (err) {
      setError(err.data?.error || err.message);
    } finally {
      setSaving(false);
    }
  }

  const draftTotals = buildTotals();
  const draftTotal = items.reduce((sum, i) => {
    const up = Number(i.unitPrice);
    const qty = Number(i.quantity) || 1;
    return sum + (Number.isFinite(up) && up > 0 ? normalizeAmount(up * qty) : normalizeAmount(i.amount));
  }, 0);

  return (
    <motion.div
      ref={cardRef}
      className="new-bill-card"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
    >
      <div className="new-bill-card-header">
        <div className="new-bill-card-title-wrap">
          <div className="new-bill-card-title-icon">
            <Receipt size={14} />
          </div>
          <span className="new-bill-card-title-text" style={{ fontWeight: 600, color: 'var(--text)' }}>
            {mode === 'edit' ? 'Edit Bill' : 'New Bill'}
          </span>
        </div>
        <button type="button" className="new-bill-card-close" onClick={onCancel}>
          <X size={16} />
        </button>
      </div>

      <div className="new-bill-card-body">
        <div>
          <label className="label-glass">Bill name</label>
          <input
            ref={billNameInputRef}
            type="text"
            value={billName}
            onChange={(e) => setBillName(e.target.value)}
            onFocus={() => window.setTimeout(() => revealBillNameInput('smooth'), 200)}
            placeholder="e.g. Dinner at Pizza Place"
            className="input-glass bill-name-input"
            style={{ minHeight: 40, padding: '10px 14px', fontSize: '0.875rem' }}
          />
        </div>

        {mode !== 'edit' && (
          <div className="receipt-ocr-block">
            <label className="label-glass">Auto-fill from receipt</label>
            <label className={`btn-add-item receipt-upload-btn ${ocrLoading ? 'receipt-upload-btn--disabled' : ''}`}>
              <Upload size={16} />
              {ocrLoading ? 'Scanning receipt...' : 'Upload receipt image'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
                onChange={importFromReceiptFile}
                disabled={ocrLoading}
              />
            </label>
            <p className="receipt-ocr-help">JPG, PNG, WEBP, or HEIC up to 6MB. Receipt images are analyzed directly with AI.</p>
            {ocrMessage && <p className="receipt-ocr-message">{ocrMessage}</p>}
          </div>
        )}

        <div className="new-bill-divider" />

        <button
          type="button"
          className="section-card-toggle"
          onClick={() => setShowManualItemForm((prev) => !prev)}
          aria-expanded={showManualItemForm}
        >
          <ShoppingCart size={16} className="new-bill-subtitle-icon" />
          <span className="section-card-toggle-label">Add items manually</span>
          <span className="section-card-toggle-meta">Optional</span>
          {showManualItemForm ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        <AnimatePresence initial={false}>
          {showManualItemForm && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="section-card-panel"
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label className="label-glass" style={{ fontSize: '0.75rem', marginBottom: 6 }}>Item name</label>
                  <input
                    type="text"
                    value={itemForm.name}
                    onChange={(e) => setItemForm((c) => ({ ...c, name: e.target.value }))}
                    placeholder="e.g. Margherita Pizza"
                    className="input-glass"
                    style={{ minHeight: 40, padding: '10px 12px', fontSize: '0.875rem' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <label className="label-glass" style={{ fontSize: '0.75rem', marginBottom: 6 }}>Price ($)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={itemForm.amount}
                      onChange={(e) => setItemForm((c) => ({ ...c, amount: e.target.value }))}
                      placeholder="0.00"
                      className="input-glass"
                      style={{ minHeight: 40, padding: '10px 12px', fontSize: '0.875rem' }}
                    />
                  </div>
                  <span style={{ color: 'var(--text-muted-3)', fontSize: '0.8rem', paddingBottom: 12 }}>x</span>
                  <div style={{ flex: 0, minWidth: 60 }}>
                    <label className="label-glass" style={{ fontSize: '0.75rem', marginBottom: 6 }}>Qty</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={itemForm.quantity}
                      onChange={(e) => setItemForm((c) => ({ ...c, quantity: e.target.value }))}
                      placeholder="1"
                      className="input-glass"
                      style={{ minHeight: 40, padding: '10px 12px', fontSize: '0.875rem' }}
                    />
                  </div>
                  {normalizeAmount(itemForm.amount) > 0 && Number(itemForm.quantity) > 1 && (
                    <span style={{ color: 'var(--text-muted-3)', fontSize: '0.8rem', paddingBottom: 12 }}>
                      = {formatMoney(normalizeAmount(normalizeAmount(itemForm.amount) * (Number(itemForm.quantity) || 1)))}
                    </span>
                  )}
                </div>

                <div>
                  <label className="label-glass" style={{ fontSize: '0.75rem', marginBottom: 8 }}>Split between</label>
                  <div className="new-bill-chips">
                    {members.map((m) => {
                      const isSelected = itemForm.splitBetween.includes(m.id);
                      return (
                        <button
                          type="button"
                          key={m.id}
                          className={`chip-member ${isSelected ? 'selected' : ''}`}
                          onClick={() => toggleMember(m.id)}
                        >
                          <span className={`avatar-gradient ${getAvatarColor(m.id)}`} style={{ width: 20, height: 20, fontSize: '0.6rem' }}>
                            {getInitial(m.name)}
                          </span>
                          {formatDisplayName(m.name)}
                          {isSelected && <Check size={12} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-add-item"
                  onClick={addItem}
                  disabled={!itemForm.name.trim() || normalizeAmount(itemForm.amount) <= 0 || itemForm.splitBetween.length === 0}
                >
                  <Plus size={16} />
                  Add item to bill
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {error && <p className="error" style={{ marginTop: 12 }}>{error}</p>}

        {items.length > 0 && (
          <>
            <div className="added-items-block">
              <div className="added-items-header">
                <span>{items.length} item{items.length === 1 ? '' : 's'} added</span>
                <span>Total: <strong style={{ color: 'var(--text-muted-3)' }}>{formatMoney(draftTotal)}</strong></span>
              </div>
              <ul className="added-items-list">
                {items.map((item) => (
                  <li key={item.id} className="added-item-row">
                    <div className="added-item-main">
                      <div className="added-item-fields">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItem(item.id, { name: e.target.value })}
                          className="input-glass added-item-input added-item-name"
                          placeholder="Item name"
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unitPrice ?? item.amount}
                          onChange={(e) => updateItem(item.id, { unitPrice: e.target.value })}
                          className="input-glass added-item-input added-item-price"
                          placeholder="Price"
                          title="Unit price"
                        />
                        <span className="added-item-x">x</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={item.quantity ?? 1}
                          onChange={(e) => updateItem(item.id, { quantity: e.target.value })}
                          className="input-glass added-item-input added-item-qty"
                          placeholder="Qty"
                          title="Quantity"
                        />
                        <span className="added-item-total">
                          = {formatMoney(normalizeAmount((Number(item.unitPrice ?? item.amount) || 0) * (Number(item.quantity) || 1)))}
                        </span>
                      </div>
                      <div className="new-bill-chips added-item-chips">
                        {members.map((member) => {
                          const selected = item.splitBetween.includes(member.id);
                          return (
                            <button
                              type="button"
                              key={`${item.id}-${member.id}`}
                              className={`chip-member chip-member--compact ${selected ? 'selected' : ''}`}
                              onClick={() => toggleItemMember(item.id, member.id)}
                            >
                              <span className={`avatar-gradient ${getAvatarColor(member.id)}`} style={{ width: 16, height: 16, fontSize: '0.55rem' }}>
                                {getInitial(member.name)}
                              </span>
                              {formatDisplayName(member.name)}
                            </button>
                          );
                        })}
                      </div>
                      <div className="added-item-meta">
                        {item.splitBetween.length > 0
                          ? `Split ${item.splitBetween.length > 1 ? `${item.splitBetween.length} ways` : 'with 1 person'}`
                          : 'Pick at least one person'}
                      </div>
                    </div>
                    <button type="button" className="btn-text-danger" onClick={() => removeItem(item.id)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div style={{ marginTop: 16 }}>
              <p className="welcome-sub" style={{ marginBottom: 12 }}>
                Who owes what: {members.map((m) => (
                  <span key={m.id} style={{ marginRight: 8 }}>{formatDisplayName(m.name)} {formatMoney(draftTotals[m.id] ?? 0)}</span>
                ))}
              </p>
              <button
                type="button"
                className="btn-save-bill"
                onClick={finalize}
                disabled={saving}
              >
                {saving ? <span className="spinner" /> : `${mode === 'edit' ? 'Save changes' : 'Save bill'}${items.length > 0 ? ` (${formatMoney(draftTotal)})` : ''}`}
              </button>
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
}
