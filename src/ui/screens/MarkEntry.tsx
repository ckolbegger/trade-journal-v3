import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { UiFacade } from '../../app/compose.ts';
import type { ExpectedResolutionRevision, MarkResolution } from '../../app/types.ts';
import type { Instrument } from '../../domain/instrument/index.ts';
import { acknowledgedUnavailableStatusLabel, instrumentLabel } from '../calculation-words.ts';
import { decimalMoney, fetchedWords, shortDate } from '../format.ts';
import { useRuntime } from '../runtime.tsx';
import { fieldIssues } from './form-issues.tsx';
import { describeMarkIssues, ZERO_MARK_NOTE } from './mark-issues.ts';
import type { FieldIssue } from './plan-issues.ts';

export interface MarkEntryProps {
  readonly facade: UiFacade;
  readonly instrumentKey: string;
  // The Instrument the key names: the region is named by its label, never by the key (convention C6).
  readonly instrument: Instrument;
  readonly tradingDate: string;
  // The key's resolution and the revision it was read at; every save binds to that revision.
  readonly resolution: MarkResolution;
  readonly resolutionRevision: ExpectedResolutionRevision;
  // Whether an acknowledged key offers Withdraw; the Review's earlier sessions do not (A57).
  readonly withdraw?: boolean;
  // Reports whether a value has been entered (update deferral, D1 A5).
  readonly onDirtyChange: (dirty: boolean) => void;
  // Called once a save has been written, with what the key now reports, so the host can read what the Mark changed again.
  readonly onSaved?: (saved: { readonly resolution: MarkResolution; readonly resolutionRevision: ExpectedResolutionRevision }) => void;
  // Whether a key without an exact Mark offers Enter and "Can't get a price" here; the Marks panel (A153) takes those as drafts instead.
  readonly offerEntry?: boolean;
  // Shown under the key's status, inside its region: the host's own controls for the key.
  readonly children?: ReactNode;
  // The grid's cell editor is a box titled with its cell and status (P160); `draftStatus` is the status of a draft held over the key.
  readonly titled?: boolean;
  readonly draftStatus?: string;
}

// The plan's and the acceptance rows' exact label, with a straight apostrophe.
const CANT_GET_A_PRICE = "Can't get a price";
const ACKNOWLEDGMENT_REASON_REQUIRED = "Enter why you can't get a price.";
const FORM_LABEL ={ Enter: 'Enter the Mark', Correct: 'Correct the Mark', Acknowledge: CANT_GET_A_PRICE } as const;
const SAVE_LABEL = { Enter: 'Save Mark', Correct: 'Save correction', Acknowledge: 'Save acknowledgment' } as const;

// The resolution kinds each form's intention can be saved under.
const FITS: Record<'Enter' | 'Correct' | 'Acknowledge', readonly MarkResolution['kind'][]> = {
  Correct: ['Available'],
  Enter: ['Missing', 'AcknowledgedUnavailable'],
  Acknowledge: ['Missing'],
};

// A Mark's source in words: Manual, or where it was fetched from (W167), never the provider's id.
const sourceWords = (mark: Extract<MarkResolution, { kind: 'Available' }>['mark'], timeZone?: string): string => (mark.source === 'Manual' ? mark.source : fetchedWords(mark.observedAt, timeZone));

// The status words of a key's resolution, as its editor's status line has them.
// An Available key's figure is in its status line below, so its title says only the source.
function statusWords(resolution: MarkResolution, timeZone?: string): string {
  if (resolution.kind === 'Available') return sourceWords(resolution.mark, timeZone);
  return resolution.kind === 'Missing' ? 'Missing' : acknowledgedUnavailableStatusLabel();
}

// One Instrument's Mark for one session: its resolution and the actions that change it.
export function MarkEntry({ facade, instrumentKey, instrument, tradingDate, resolution: initial, resolutionRevision: initialRevision, withdraw = true, onDirtyChange, onSaved, offerEntry = true, children, titled = false, draftStatus }: MarkEntryProps) {
  const { writable, report, timeZone } = useRuntime();
  const [resolution, setResolution] = useState(initial);
  const [revision, setRevision] = useState(initialRevision);
  // A refreshed Review hands this key a newer resolution with a newer revision; entered values and the open form stay.
  // The resolution follows its revision, so an equivalent stale prop never undoes a save.
  const [seenRevision, setSeenRevision] = useState(initialRevision);
  const resynced = seenRevision !== initialRevision;
  if (resynced) {
    setSeenRevision(initialRevision);
    setResolution(initial);
    setRevision(initialRevision);
  }
  // The open form, if any: entering the first Mark, correcting the effective one, or saying no price can be had.
  const [mode, setMode] = useState<'Enter' | 'Correct' | 'Acknowledge' | undefined>();
  const [price, setPrice] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState('');
  // Unsaved while a value has been entered; opening a form enters nothing.
  const dirty = price !== '' || reason !== '';
  // Read only: an open form stays (disabled) only while it holds entered values, and no action is offered.
  const showForm = writable || dirty;
  const showActions = writable && !mode;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  // Leaving abandons the values, so the form no longer holds an update back.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const [issues, setIssues] = useState<readonly FieldIssue[]>([]);
  // Field names and element ids are prefixed, since several Instruments share a page.
  const uid = useId();
  // The key changed after the form opened: nothing was saved, and the values stay for review.
  const [conflict, setConflict] = useState<false | 'kept' | 'closed'>(false);
  // The write failed in storage: nothing was saved, and the values stay for a retry.
  // Which save could not write: a Withdraw has no entered values to keep, so its notice differs.
  const [storageFailed, setStorageFailed] = useState<false | 'form' | 'withdraw'>(false);
  // The pressed Enter, Correct or "Can't get a price" is replaced by its form: focus goes to the form's first field.
  useEffect(() => {
    if (mode) form.current?.querySelector<HTMLElement>('input, textarea')?.focus();
  }, [mode]);
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (conflict || storageFailed) noticeRef.current?.focus();
  }, [conflict, storageFailed]);
  const { fieldError, describedBy } = fieldIssues(issues);
  // An issue about the Mark as a whole has no field to sit beside.
  const keyIssue = issues.find((i) => i.field === `${uid}-key`);
  // A rejected save takes focus to the first issue's field, or to the message of an issue about the Mark as a whole.
  useEffect(() => {
    const first = issues[0];
    if (first) document.getElementById(first.field)?.focus();
  }, [issues]);

  // A form opens with the last result's Conflict, storage-failure notice and issues cleared, since they belonged to an earlier attempt.
  const openForm = (next: 'Enter' | 'Correct' | 'Acknowledge' | undefined) => {
    setMode(next);
    setIssues([]);
    setConflict(false);
    setStorageFailed(false);
  };
  // Closing the form discards what was entered; nothing is kept as a draft.
  const closeForm = () => {
    openForm(undefined);
    setPrice('');
    setReason('');
  };
  // A refresh that leaves the open form's intention without a fitting key closes it: the form would submit something the Mark no longer allows.
  if (resynced && mode && !FITS[mode].includes(initial.kind)) {
    closeForm();
    setConflict('closed');
  }
  const key = { instrumentKey, tradingDate, expectedResolutionRevision: revision };
  // One save at a time: a second would carry the same expected revision, and a late Saved would close the form over newer input.
  const [saving, setSaving] = useState(false);
  const save = async (command: Parameters<UiFacade['MarketData']['save']>[0]) => {
    setSaving(true);
    let result;
    try {
      result = await facade.MarketData.save(command);
    } finally {
      setSaving(false);
    }
    // A refusal to write switches the whole shell to read only; the form keeps its values.
    report(result);
    // The shared message names a correction; an acknowledgment has none, so its reason is asked for in its own words.
    setIssues(
      result.kind === 'Rejected'
        ? describeMarkIssues(result.issues, uid, instrument).map((issue) => (command.intention === 'AssertUnavailable' && issue.code === 'ReasonRequired' ? { ...issue, message: ACKNOWLEDGMENT_REASON_REQUIRED } : issue))
        : [],
    );
    setConflict(result.kind === 'Conflict' ? 'kept' : false);
    setStorageFailed(result.kind === 'StorageFailure' ? (command.intention === 'WithdrawAcknowledgment' ? 'withdraw' : 'form') : false);
    if (result.kind === 'Conflict') {
      setResolution(result.resolution);
      setRevision(result.resolutionRevision);
    }
    if (result.kind === 'Saved') {
      setResolution(result.resolution);
      setRevision(result.resolutionRevision);
      closeForm();
      onSaved?.({ resolution: result.resolution, resolutionRevision: result.resolutionRevision });
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save(
      mode === 'Acknowledge'
        ? { intention: 'AssertUnavailable', ...key, reason }
        : mode === 'Correct'
          ? { intention: 'CorrectMark', ...key, price: price.trim(), reason }
          : { intention: 'RecordInitialManualMark', ...key, price: price.trim() },
    );
  };

  return (
    <section aria-label={`${instrumentLabel(instrument, timeZone)} Mark, ${shortDate(tradingDate)}`} data-instrument-key={instrumentKey}>
      {titled && <div className="cell-editor-title" data-title={`${instrumentLabel(instrument, timeZone)} Mark, ${shortDate(tradingDate)} · ${draftStatus ?? statusWords(resolution, timeZone)}`} />}
      {resolution.kind === 'Available' && (
        <p>
          <span className="number">{decimalMoney(resolution.mark.price)}</span> · {sourceWords(resolution.mark, timeZone)}
          {resolution.mark.correctionReason !== undefined && ` · Corrected: ${resolution.mark.correctionReason}`}
        </p>
      )}
      {resolution.kind === 'AcknowledgedUnavailable' && (
        <p>
          <strong>{acknowledgedUnavailableStatusLabel()}</strong> · You said you can’t get a price
          {resolution.acknowledgment.reason !== undefined && `: ${resolution.acknowledgment.reason}`}
        </p>
      )}
      {resolution.kind === 'Missing' && (
        <p>
          <strong>Missing</strong>
        </p>
      )}
      {conflict && (
        <div ref={noticeRef} role="alert" tabIndex={-1} className="banner warning">
          <p>
            <strong>This Mark changed after you opened it.</strong> Nothing was saved.{' '}
            {conflict === 'closed' ? 'The form was closed, and the current Mark is shown above.' : 'The current Mark is shown above, and your values are kept below.'}
          </p>
        </div>
      )}
      {storageFailed && (
        <div ref={noticeRef} role="alert" tabIndex={-1} className="banner warning">
          <p>
            {storageFailed === 'withdraw' ? (
              <>
                <strong>The acknowledgment could not be withdrawn.</strong> Nothing was saved, so you can try again.
              </>
            ) : (
              <>
                <strong>This Mark could not be saved.</strong> Nothing was saved. Your values are kept, so you can try again.
              </>
            )}
          </p>
        </div>
      )}
      {keyIssue && (
        <p id={keyIssue.field} tabIndex={-1} className="field-error">
          {keyIssue.message}
        </p>
      )}
      {showForm && mode && (
        <form ref={form} aria-label={FORM_LABEL[mode]} noValidate onSubmit={submit}>
          {mode === 'Correct' && resolution.kind === 'Available' && <p>{`Current price ${decimalMoney(resolution.mark.price)}`}</p>}
          {mode !== 'Acknowledge' && (
            <div className="field">
              <label>
                Price
                <input id={`${uid}-price`} inputMode="decimal" value={price} disabled={!writable} onChange={(e) => setPrice(e.target.value)} {...describedBy(`${uid}-price`)} />
              </label>
              {fieldError(`${uid}-price`)}
              <p className="hint">{ZERO_MARK_NOTE}</p>
            </div>
          )}
          {mode !== 'Enter' && (
            <div className="field">
              <label>
                Reason (required)
                <textarea id={`${uid}-reason`} value={reason} disabled={!writable} onChange={(e) => setReason(e.target.value)} {...describedBy(`${uid}-reason`)} />
              </label>
              {fieldError(`${uid}-reason`)}
            </div>
          )}
          <button type="submit" className="pill primary" disabled={saving || !writable}>
            {SAVE_LABEL[mode]}
          </button>
          <button type="button" className="pill secondary" onClick={closeForm} disabled={saving}>
            Cancel
          </button>
        </form>
      )}
      {children}
      {showActions && (
        <>
          {offerEntry && resolution.kind !== 'Available' && (
            <button type="button" className="pill secondary" onClick={() => openForm('Enter')} disabled={saving}>
              Enter
            </button>
          )}
          {offerEntry && resolution.kind === 'Missing' && (
            <button type="button" className="pill secondary" onClick={() => openForm('Acknowledge')} disabled={saving}>
              {CANT_GET_A_PRICE}
            </button>
          )}
          {withdraw && resolution.kind === 'AcknowledgedUnavailable' && (
            <button type="button" className="pill secondary" onClick={() => void save({ intention: 'WithdrawAcknowledgment', ...key })} disabled={saving}>
              Withdraw
            </button>
          )}
          {resolution.kind === 'Available' && (
            <button type="button" className="pill secondary" onClick={() => openForm('Correct')} disabled={saving}>
              Correct
            </button>
          )}
        </>
      )}
    </section>
  );
}
