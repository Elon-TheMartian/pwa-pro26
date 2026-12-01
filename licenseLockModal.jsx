import { useState, useEffect } from 'react';
import { ShieldAlert, KeyRound, Lock, X } from 'lucide-react';
import { activateLicenseKey } from '../utils/license';

export default function LicenseLockModal({
    isOpen,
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

    return (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-3xl bg-[#111827] border border-slate-700 text-white p-5 shadow-2xl space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-400/25 flex items-center justify-center text-rose-300">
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
                            <p className="text-xs text-slate-400 mt-0.5">
                                {reason || 'Enter your license key to continue using PharmaScan.'}
                            </p>
                        </div>
                    </div>

                    {canDismiss && onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-800 transition cursor-pointer"
                            aria-label="Close license modal"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                    <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                            className="w-full rounded-xl bg-[#0c111d] border border-slate-700 focus:border-indigo-400 focus:outline-none px-3.5 py-2.5 text-xs font-semibold tracking-wider uppercase text-white placeholder:normal-case placeholder:font-normal placeholder:text-slate-500"
                        />
                    </div>

                    {errorMsg && (
                        <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-200">
                            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                            <span>{errorMsg}</span>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-2.5 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold transition cursor-pointer"
                    >
                        {isSubmitting ? 'Verifying...' : 'Activate & Unlock'}
                    </button>
                </form>
            </div>
        </div>
    );
}
