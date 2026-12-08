import { useState } from 'react';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmKind?: 'primary' | 'success' | 'danger' | 'warn';
  requireReason?: boolean;
  reasonPlaceholder?: string;
  busy?: boolean;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  confirmKind = 'primary',
  requireReason = false,
  reasonPlaceholder = 'Enter operational reason...',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [reason, setReason] = useState('');

  if (!open) return null;

  const btnClass =
    confirmKind === 'success'
      ? 'btn btn-success'
      : confirmKind === 'danger'
        ? 'btn btn-danger'
        : confirmKind === 'warn'
          ? 'btn btn-warn'
          : 'btn btn-primary';

  const canSubmit = !requireReason || reason.trim().length >= 3;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
      <div className="modal-card">
        <h2 id="confirm-modal-title" style={{ margin: 0, fontSize: '1.08rem' }}>
          {title}
        </h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{description}</p>

        {requireReason && (
          <div className="field">
            <label className="field-label" htmlFor="confirm-reason-input">
              Dispatcher Reason (required)
            </label>
            <textarea
              id="confirm-reason-input"
              className="textarea"
              rows={3}
              placeholder={reasonPlaceholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btnClass}
            disabled={busy || !canSubmit}
            onClick={() => {
              onConfirm(requireReason ? reason.trim() : undefined);
              setReason('');
            }}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
