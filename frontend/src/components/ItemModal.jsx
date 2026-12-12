const statusNames = {
    planned: 'Запланирована',
    in_progress: 'В процессе',
    done: 'Выполнена',
};

function formatDate(value) {
    if (!value) return 'Не указано';

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleDateString('ru-RU');
}

export default function ItemModal({ item, type, onClose }) {
    const isTask = type === 'task';

    return (
        <div
            onClick={onClose}
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1000,
                background: 'rgba(0, 0, 0, 0.4)',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                padding: 20,
                boxSizing: 'border-box',
            }}
        >
            <div
                onClick={(event) => event.stopPropagation()}
                style={{
                    width: '100%',
                    maxWidth: 500,
                    maxHeight: '80vh',
                    overflowY: 'auto',
                    boxSizing: 'border-box',
                    padding: 24,
                    borderRadius: 12,
                    background: 'white',
                    boxShadow: '0 8px 30px rgba(0, 0, 0, 0.2)',
                }}
            >
                <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 16,
                    marginBottom: 20,
                }}>
                    <h2 style={{
                        margin: 0,
                        fontSize: 22,
                        overflowWrap: 'anywhere',
                    }}>
                        {item.title}
                    </h2>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Закрыть"
                        style={{
                            border: 'none',
                            background: 'transparent',
                            fontSize: 26,
                            cursor: 'pointer',
                            color: '#666',
                        }}
                    >
                        ×
                    </button>
                </div>

                {isTask ? (
                    <>
                        <p>
                            <strong>Предмет:</strong>{' '}
                            {item.subject_name || 'Не указан'}
                        </p>

                        <p>
                            <strong>Статус:</strong>{' '}
                            {statusNames[item.status] || item.status}
                        </p>

                        <p>
                            <strong>Срок выполнения:</strong>{' '}
                            {formatDate(item.deadline)}
                        </p>

                        <div style={{ marginTop: 20 }}>
                            <strong>Описание:</strong>
                            <p style={{
                                whiteSpace: 'pre-wrap',
                                overflowWrap: 'anywhere',
                                color: '#444',
                                lineHeight: 1.5,
                            }}>
                                {item.description || 'Описание отсутствует'}
                            </p>
                        </div>
                    </>
                ) : (
                    <>
                        <p>
                            <strong>Предмет:</strong>{' '}
                            {item.subject_name || 'Не указан'}
                        </p>

                        {(item.lesson_date || item.lesson_start) && (
                            <p>
                                <strong>Дата и время пары:</strong>{' '}
                                {item.lesson_date
                                    ? formatDate(item.lesson_date)
                                    : ''}
                                {item.lesson_start
                                    ? `, ${item.lesson_start}`
                                    : ''}
                            </p>
                        )}

                        <div style={{ marginTop: 20 }}>
                            <strong>Текст заметки:</strong>
                            <p style={{
                                whiteSpace: 'pre-wrap',
                                overflowWrap: 'anywhere',
                                color: '#444',
                                lineHeight: 1.5,
                            }}>
                                {item.body || 'Заметка пустая'}
                            </p>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
