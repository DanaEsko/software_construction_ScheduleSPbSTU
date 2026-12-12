// Буквы для кружка аккаунта: инициалы из ФИО, а если ФИО нет, первая буква почты
export function initials(fullName, email) {
    const words = (fullName || '').trim().split(/\s+/).filter(Boolean);
    if (words.length > 0) {
        return words.slice(0, 2).map(w => w[0].toUpperCase()).join('');
    }
    return (email || '?')[0].toUpperCase();
}
