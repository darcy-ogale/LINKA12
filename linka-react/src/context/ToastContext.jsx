import { createContext, useCallback, useContext, useRef, useState } from 'react';
import UiModal from '../components/UiModal';

const ToastContext = createContext(null);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const idRef = useRef(0);

  const toast = useCallback((message, kind = 'info') => {
    const id = ++idRef.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 4200 : 2600);
  }, []);

  /** confirm({ title, message, confirmLabel, danger }) → Promise<boolean> */
  const confirm = useCallback((opts) => new Promise((resolve) => setDialog({ ...opts, resolve })), []);
  const close = (v) => { dialog?.resolve(v); setDialog(null); };

  return (
    <ToastContext.Provider value={{ toast, confirm }}>
      {children}
      <div aria-live="polite" role="status">
        {toasts.map((t, i) => (
          <div key={t.id} className="ui-toast" style={{ bottom: 22 + i * 56, background: t.kind === 'error' ? '#b42318' : undefined }}>
            {t.message}
          </div>
        ))}
      </div>
      {dialog && (
        <UiModal title={dialog.title || 'Are you sure?'} onClose={() => close(false)} width={440}>
          <p className="lk-dialog-msg" style={{ margin: '0 0 6px', lineHeight: 1.5 }}>{dialog.message}</p>
          <div className="ui-actions">
            <button type="button" className="ui-btn soft" onClick={() => close(false)}>Cancel</button>
            <button type="button" className={`ui-btn ${dialog.danger ? 'danger' : 'primary'}`} onClick={() => close(true)}>
              {dialog.confirmLabel || 'Confirm'}
            </button>
          </div>
        </UiModal>
      )}
    </ToastContext.Provider>
  );
}
