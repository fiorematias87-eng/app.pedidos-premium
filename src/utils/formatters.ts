export const formatCurrency = (amount: number, currency: string = 'USD'): string => {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: currency,
    }).format(amount);
};

export const mergeStoreDescription = (description?: string | null, subtitle?: string | null): string => {
    const parts = [description?.trim(), subtitle?.trim()].filter((part): part is string => Boolean(part));
    return [...new Set(parts)].join(', ');
};

export const parseNumericAmount = (value: unknown): number => {
    const normalized = String(value ?? '').trim().replace(/[^\d,.-]/g, '').replace(',', '.');
    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
};

export const calculateCashChange = (pagaCon: unknown, subtotal: unknown, envio: unknown): number =>
    Math.max(0, parseNumericAmount(pagaCon) - parseNumericAmount(subtotal) - parseNumericAmount(envio));

export const formatDate = (date: Date, options?: Intl.DateTimeFormatOptions): string => {
    return new Intl.DateTimeFormat('en-US', options).format(date);
};

export const formatOrderStatus = (status: string): string => {
    const statusMap: { [key: string]: string } = {
        pending: 'Pending',
        in_progress: 'In Progress',
        completed: 'Completed',
        cancelled: 'Cancelled',
    };
    return statusMap[status] || 'Unknown Status';
};