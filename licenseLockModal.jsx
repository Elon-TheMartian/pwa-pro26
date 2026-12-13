import { useState, useEffect } from 'react';
import { ShieldAlert, KeyRound, Lock, X } from 'lucide-react';
import { activateLicenseKey } from '../utils/license';

export default function LicenseLockModal({
    isOpen,
    isLight = false,
    canDismiss = false,
    reason = '',
    onClose,
    onUnlocked,
}) {
    const [keyInput, setKeyInput] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setErrorMsg('');
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleSubmit = (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        setIsSubmitting(true);
        const result = activateLicenseKey(keyInput);
        setIsSubmitting(false);

        if (!result.ok) {
            setErrorMsg(result.message || 'Invalid license key.');
            return;
        }

        setErrorMsg('');
        setKeyInput('');

        if (onUnlocked) {
            onUnlocked(result.state);
        }
    };

    const cardTheme = isLight
        ? 'bg-white border-slate-200 text-slate-900'
        : 'bg-[#111827] border-slate-700 text-white';

    const headerTheme = isLight ? 'border-slate-200' : 'border-slate-800';

    const descriptionTheme = isLight ? 'text-slate-500' : 'text-slate-400';

    const closeTheme = isLight
        ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
        : 'text-slate-400 hover:bg-slate-800';

    const labelTheme = isLight ? 'text-slate-600' : 'text-slate-300';

    const inputTheme = isLight
        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-emerald-500'
        : 'bg-[#0c111d] border-slate-700 text-white placeholder:text-slate-500 focus:border-indigo-400';

    const buttonTheme = isLight
        ? 'bg-emerald-600 hover:bg-emerald-500'
        : 'bg-indigo-500 hover:bg-indigo-400';

    return (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div
                className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl space-y-4 ${cardTheme}`}
            >
                <div
                    className={`flex items-start justify-between gap-3 border-b pb-3 ${headerTheme}`}
                >
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-400/25 flex items-center justify-center text-rose-400">
                            {canDismiss ? (
                                <KeyRound className="w-5 h-5" />
                            ) : (
                                <Lock className="w-5 h-5" />
                            )}
                        </div>

                        <div>
                            <h2 className="text-sm font-bold">
                                {canDismiss ? 'License Key Activation' : 'App Locked — Trial Ended'}
                            </h2>

                            <p className={`text-xs mt-0.5 ${descriptionTheme}`}>
                                {reason || 'Enter your license key to continue using PharmaScan.'}
                            </p>
                        </div>
                    </div>

                    {canDismiss && onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className={`p-1.5 rounded-xl transition cursor-pointer ${closeTheme}`}
                            aria-label="Close license modal"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                    <div>
                        <label className={`block text-xs font-medium mb-1.5 ${labelTheme}`}>
                            License Key
                        </label>

                        <input
                            type="text"
                            value={keyInput}
                            onChange={(e) => {
                                setKeyInput(e.target.value);
                                if (errorMsg) setErrorMsg('');
                            }}
                            placeholder="e.g. PS=XXXX-XXXX-XXXX"
                            autoFocus
                            className={`w-full rounded-xl border focus:outline-none px-3.5 py-2.5 text-xs font-semibold tracking-wider uppercase placeholder:normal-case placeholder:font-normal ${inputTheme}`}
                        />
                    </div>

                    {errorMsg && (
                        <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                            <ShieldAlert className="w-4 h-4 text-rose-400  shrink-0" />
                            <span>{errorMsg}</span>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className={`w-full py-2.5 rounded-2xl text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60 ${buttonTheme}`}
                    >
                        {isSubmitting ? 'Verifying...' : 'Activate & Unlock'}
                    </button>
                </form>
            </div>
        </div>
    );
}
