const STORAGE_KEY = 'pharmascan_license_v1';

// Repeated testing ke liye short trial window (2 minutes)
// Real production/15-day trial ke liye: 15 * 24 * 60 * 60 * 1000
const TRIAL_DURATION_MS = 15 * 24 * 60 * 60 * 1000;

const VALID_KEYS = new Set(['PHARMA-BOSS-2026', 'PHARMA-QTA-PRO-100', 'TEST-UNLOCK-9999']);

function generateDeviceId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readRawState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function writeRawState(state) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Ignore storage errors
    }
}

export function initOrGetTrialState() {
    const now = Date.now();
    let state = readRawState();

    if (!state || !state.trialStartAt) {
        state = {
            deviceId: generateDeviceId(),
            trialStartAt: now,
            status: 'trial',
            licenseKey: null,
            activatedAt: null,
        };
        writeRawState(state);
    }

    if (state.status === 'active' && state.licenseKey) {
        return {
            status: 'active',
            daysLeft: null,
            minutesLeft: null,
            licenseKey: state.licenseKey,
            deviceId: state.deviceId,
            reason: null,
        };
    }

    const elapsedMs = Math.max(0, now - Number(state.trialStartAt));
    const remainingMs = Math.max(0, TRIAL_DURATION_MS - elapsedMs);

    if (remainingMs <= 0) {
        const expiredState = { ...state, status: 'expired' };
        writeRawState(expiredState);
        return {
            status: 'expired',
            daysLeft: 0,
            minutesLeft: 0,
            licenseKey: null,
            deviceId: expiredState.deviceId,
            reason: 'Trial expired. Enter a valid license key to unlock.',
        };
    }

    const minutesLeft = Math.max(1, Math.ceil(remainingMs / (60 * 1000)));
    const daysLeft = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

    return {
        status: 'trial',
        daysLeft,
        minutesLeft,
        licenseKey: null,
        deviceId: state.deviceId,
        reason: null,
    };
}

export function activateLicenseKey(inputKey) {
    const normalizedKey = String(inputKey || '')
        .trim()
        .toUpperCase();

    if (!normalizedKey) {
        return {
            ok: false,
            message: 'Please enter a license key first.',
        };
    }

    if (!VALID_KEYS.has(normalizedKey)) {
        return {
            ok: false,
            message: 'Invalid license key. Check the key and try again.',
        };
    }

    const current = readRawState() || {
        deviceId: generateDeviceId(),
        trialStartAt: Date.now(),
    };

    const updated = {
        ...current,
        status: 'active',
        licenseKey: normalizedKey,
        activatedAt: new Date().toISOString(),
    };

    writeRawState(updated);

    return {
        ok: true,
        message: 'License key verified! App unlocked.',
        state: initOrGetTrialState(),
    };
}

// Testing helper: app ko foran expired/locked state mein bhejne ke liye
export function forceLockNowForTesting() {
    const current = readRawState() || {
        deviceId: generateDeviceId(),
        trialStartAt: Date.now() - TRIAL_DURATION_MS - 1000,
    };

    const lockedState = {
        ...current,
        status: 'expired',
        licenseKey: null,
        trialStartAt: Date.now() - TRIAL_DURATION_MS - 1000,
    };

    writeRawState(lockedState);
    return initOrGetTrialState();
}

// Testing helper: fresh 2-minute trial start karne ke liye
export function resetTrialForTesting() {
    const current = readRawState() || { deviceId: generateDeviceId() };
    const freshTrial = {
        ...current,
        trialStartAt: Date.now(),
        status: 'trial',
        licenseKey: null,
        activatedAt: null,
    };
    writeRawState(freshTrial);
    return initOrGetTrialState();
}
