// clientsStore.js (ya apne DB/JSON store se replace kar lena)
const clients = new Map([
    [
        'store-quetta-01',
        {
            clientId: 'store-quetta-01',
            shopName: 'Al-Shifa Medical Store',
            status: 'ACTIVE', // "ACTIVE" | "SUSPENDED"
            monthlyQuota: 150,
            scansUsed: 12,
            supportExpiresAt: '2027-06-01', // 6-month active support window
        },
    ],
]);

export function getClientAccount(clientId) {
    if (!clientId || typeof clientId !== 'string') return null;
    return clients.get(clientId.trim()) || null;
}

export function canClientScan(client) {
    if (!client) {
        return {
            allowed: false,
            code: 'UNKNOWN_CLIENT',
            message: 'Account not found. Contact support.',
        };
    }
    if (client.status !== 'ACTIVE') {
        return {
            allowed: false,
            code: 'ACCOUNT_PAUSED',
            message: 'Scan service paused. Please clear monthly payment via EasyPaisa/JazzCash.',
        };
    }
    const remaining = Math.max(0, (client.monthlyQuota || 0) - (client.scansUsed || 0));
    if (remaining <= 0) {
        return {
            allowed: false,
            code: 'QUOTA_EXCEEDED',
            message: 'Monthly scan limit reached. Add a scan pack to continue scanning.',
        };
    }
    return { allowed: true, remaining };
}

export function consumeScanCredit(clientId, count = 1) {
    const client = getClientAccount(clientId);
    if (!client) return null;
    client.scansUsed = (client.scansUsed || 0) + count;
    return client;
}
