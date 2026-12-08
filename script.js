document.addEventListener('DOMContentLoaded', () => {
    const backBtn       = document.getElementById('back-btn');
    const headerTitle   = document.getElementById('header-title');
    const searchInput   = document.getElementById('search-input');
    const searchBar     = document.getElementById('search-bar');
    const mainContent   = document.getElementById('main-content');
    const tabs          = document.querySelectorAll('.tab');

    let allParts    = [];
    let allGuides   = [];
    let allLinks    = [];
    let currentSearch = '';
    let dataReady   = false;

    /* ---------- Загрузка всех данных ---------- */
    Promise.all([
        fetchJSON('data.json'),
        fetchJSON('guides.json'),
        fetchJSON('links.json')
    ]).then(([parts, guides, links]) => {
        allParts  = Array.isArray(parts.items)   ? parts.items   : (Array.isArray(parts)  ? parts  : []);
        allGuides = Array.isArray(guides.items)  ? guides.items  : (Array.isArray(guides) ? guides : []);
        allLinks  = Array.isArray(links.items)   ? links.items   : (Array.isArray(links)  ? links  : []);

        allParts.forEach((p, i) => { p._id = i; });
        dataReady = true;
        route();
        registerSW();
    }).catch(err => {
        console.error('Ошибка загрузки:', err);
        mainContent.innerHTML = '<p class="empty">Не удалось загрузить данные.<br>Проверьте data.json, guides.json, links.json.</p>';
    });

    function fetchJSON(url) {
        return fetch(url).then(r => {
            if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
            return r.json();
        });
    }

    /* ---------- Маршрутизация ---------- */
    function route() {
        if (!dataReady) return;

        const hash = location.hash || '#/';

        // Поиск работает только в каталоге
        if (currentSearch && (hash === '#/' || hash.startsWith('#/cat/'))) {
            return;
        }

        // Определяем активный таб
        let tab = 'catalog';
        if (hash === '#/guides') tab = 'guides';
        else if (hash === '#/links') tab = 'links';
        setActiveTab(tab);

        // Поиск виден только в каталоге
        searchBar.hidden = tab !== 'catalog';

        if (hash === '#/' || hash === '' || hash === '#/catalog') {
            showCategories();
            setHeader('Каталог', false);

        } else if (hash.startsWith('#/cat/')) {
            const cat = decodeURIComponent(hash.slice(6));
            showCategoryItems(cat);
            setHeader(cat, true);

        } else if (hash.startsWith('#/item/')) {
            const idx = parseInt(hash.slice(7), 10);
            const item = allParts[idx];
            if (!item) { location.hash = '#/'; return; }
            showItemDetail(item);
            setHeader(item.name || 'Товар', true);

        } else if (hash === '#/guides') {
            showGuides();
            setHeader('Гайды', false);

        } else if (hash === '#/links') {
            showLinks();
            setHeader('Полезные ссылки', false);

        } else {
            location.hash = '#/';
        }
    }

    window.addEventListener('hashchange', route);

    /* ---------- Табы ---------- */
    tabs.forEach(tabBtn => {
        tabBtn.addEventListener('click', () => {
            const tab = tabBtn.dataset.tab;
            currentSearch = '';
            searchInput.value = '';

            if (tab === 'catalog') {
                navigate('#/');
            } else {
                navigate('#/' + tab);
            }
        });
    });

    function setActiveTab(tab) {
        tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    }

    function setHeader(title, showBack) {
        headerTitle.textContent = title;
        backBtn.classList.toggle('hidden', !showBack);
    }

    /* ---------- Кнопка «Назад» ---------- */
    backBtn.addEventListener('click', () => {
        if (currentSearch) {
            currentSearch = '';
            searchInput.value = '';
            route();
            return;
        }

        const hash = location.hash || '#/';
        if (hash.startsWith('#/item/')) {
            const idx = parseInt(hash.slice(7), 10);
            const cat = allParts[idx]?.category || 'Без категории';
            location.hash = '#/cat/' + encodeURIComponent(cat);
        } else if (hash.startsWith('#/cat/')) {
            location.hash = '#/';
        }
    });

    /* ---------- Экран 1: Категории ---------- */
    function showCategories() {
        if (!allParts.length) {
            mainContent.innerHTML = '<p class="empty">Каталог пуст.</p>';
            return;
        }

        const counts = {};
        allParts.forEach(p => {
            const c = p.category || 'Без категории';
            counts[c] = (counts[c] || 0) + 1;
        });

        const categories = Object.keys(counts).sort((a, b) => a.localeCompare(b, 'ru'));

        mainContent.innerHTML = `<ul class="list-menu">${
            categories.map(c => `
                <li>
                    <a class="list-item" href="#/cat/${encodeURIComponent(c)}">
                        <div class="list-item-main">
                            <span class="list-item-name">${escapeHtml(c)}</span>
                            <span class="list-item-sub">${counts[c]} ${plural(counts[c], 'товар', 'товара', 'товаров')}</span>
                        </div>
                        <span class="chevron">›</span>
                    </a>
                </li>
            `).join('')
        }</ul>`;
    }

    /* ---------- Экран 2: Товары в категории (по алфавиту) ---------- */
    function showCategoryItems(category) {
        const items = allParts
            .filter(p => (p.category || 'Без категории') === category)
            .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ru'));

        if (!items.length) {
            mainContent.innerHTML = '<p class="empty">В этой категории пока нет товаров.</p>';
            return;
        }

        mainContent.innerHTML = `<ul class="list-menu">${
            items.map(p => `
                <li>
                    <a class="list-item" href="#/item/${p._id}">
                        <div class="list-item-main">
                            <span class="list-item-name">${escapeHtml(p.name || 'Без названия')}</span>
                            ${p.class ? `<span class="list-item-sub">${escapeHtml(p.class)}</span>` : ''}
                        </div>
                        <span class="chevron">›</span>
                    </a>
                </li>
            `).join('')
        }</ul>`;
    }

    /* ---------- Экран 3: Детали товара ---------- */
    function showItemDetail(item) {
        const hasDesc = item.desc && String(item.desc).trim();
        const hasArt  = item.art  && String(item.art).trim();

        mainContent.innerHTML = `
            <div class="item-detail">
                <h2 class="detail-title">${escapeHtml(item.name || 'Без названия')}</h2>

                <div class="detail-badges">
                    ${item.class    ? `<span class="badge">${escapeHtml(item.class)}</span>`    : ''}
                    ${item.category ? `<span class="badge">${escapeHtml(item.category)}</span>` : ''}
                </div>

                ${hasDesc ? `
                    <div class="detail-section">
                        <h3 class="section-title">Описание</h3>
                        <div class="desc-content">${linkify(escapeHtml(String(item.desc)))}</div>
                    </div>
                ` : ''}

                ${hasArt ? `
                    <div class="art-section">
                        <div class="art-label">Артикул</div>
                        <div class="art-value">${linkify(escapeHtml(String(item.art)))}</div>
                    </div>
                ` : ''}
            </div>
        `;
    }

    /* ---------- Экран «Гайды» (по алфавиту) ---------- */
    function showGuides() {
        if (!allGuides.length) {
            mainContent.innerHTML = '<p class="empty">Гайдов пока нет.</p>';
            return;
        }

        const sorted = [...allGuides].sort((a, b) =>
            (a.title || '').localeCompare(b.title || '', 'ru')
        );

        mainContent.innerHTML = `<ul class="list-menu">${
            sorted.map(g => `
                <li>
                    <a class="list-item" href="${escapeAttr(g.url)}" target="_blank" rel="noopener noreferrer">
                        <div class="list-item-main">
                            <span class="list-item-name">${escapeHtml(g.title)}</span>
                        </div>
                        <span class="chevron ext">↗</span>
                    </a>
                </li>
            `).join('')
        }</ul>`;
    }

    /* ---------- Экран «Полезные ссылки» (по алфавиту) ---------- */
    function showLinks() {
        if (!allLinks.length) {
            mainContent.innerHTML = '<p class="empty">Ссылок пока нет.</p>';
            return;
        }

        const sorted = [...allLinks].sort((a, b) =>
            (a.title || '').localeCompare(b.title || '', 'ru')
        );

        mainContent.innerHTML = `<ul class="list-menu">${
            sorted.map(l => {
                if (l.url) {
                    return `
                        <li>
                            <a class="list-item" href="${escapeAttr(l.url)}" target="_blank" rel="noopener noreferrer">
                                <div class="list-item-main">
                                    <span class="list-item-name">${escapeHtml(l.title)}</span>
                                </div>
                                <span class="chevron ext">↗</span>
                            </a>
                        </li>`;
                }
                // без URL (например, «Изготовление зеркал…» — по запросу)
                return `
                    <li>
                        <div class="list-item static">
                            <div class="list-item-main">
                                <span class="list-item-name">${escapeHtml(l.title)}</span>
                                ${l.note ? `<span class="list-item-sub note">${escapeHtml(l.note)}</span>` : ''}
                            </div>
                        </div>
                    </li>`;
            }).join('')
        }</ul>`;
    }

    /* ---------- Поиск ---------- */
    searchInput.addEventListener('input', e => {
        currentSearch = e.target.value.trim().toLowerCase();

        if (!currentSearch) {
            route();
            return;
        }
        showSearchResults(currentSearch);
    });

    function showSearchResults(query) {
        const matches = allParts.filter(p => {
            const hay = [p.name, p.class, p.category, p.desc, p.art]
                .filter(Boolean).join(' ').toLowerCase();
            return hay.includes(query);
        }).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ru'));

        setHeader('Результаты поиска', true);

        if (!matches.length) {
            mainContent.innerHTML = `<p class="empty">Ничего не найдено по запросу «${escapeHtml(query)}».</p>`;
            return;
        }

        mainContent.innerHTML = `
            <div class="result-info">Найдено: ${matches.length}</div>
            <ul class="list-menu">${
                matches.map(p => `
                    <li>
                        <a class="list-item" href="#/item/${p._id}">
                            <div class="list-item-main">
                                <span class="list-item-name">${escapeHtml(p.name || 'Без названия')}</span>
                                <span class="list-item-sub">${
                                    [p.category, p.class].filter(Boolean).map(escapeHtml).join(' · ')
                                }</span>
                            </div>
                            <span class="chevron">›</span>
                        </a>
                    </li>
                `).join('')
            }</ul>`;
    }

    // Клик по результату поиска должен сбросить поиск
    mainContent.addEventListener('click', e => {
        const link = e.target.closest('a[href^="#/item/"]');
        if (link && currentSearch) {
            currentSearch = '';
            searchInput.value = '';
        }
    });

    function navigate(hash) {
        if (location.hash === hash) {
            route();
        } else {
            location.hash = hash;
        }
    }

    /* ---------- Утилиты ---------- */
    function escapeHtml(s) {
        return String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
    function escapeAttr(s) { return escapeHtml(s); }

    function plural(n, one, few, many) {
        const m10 = n % 10, m100 = n % 100;
        if (m10 === 1 && m100 !== 11) return one;
        if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
        return many;
    }

    function linkify(text) {
        const re = /((?:https?:\/\/|www\.)[^\s<]+|(?:clck\.ru|ozon\.ru|sl\.aliexpress\.ru|aliexpress\.ru|wildberries\.ru|drive2\.ru|avtopilot1\.ru|mosautoshina\.ru|rockauto\.com|telegra\.ph|youtu\.be|youtube\.com|startmycar\.com|disk\.yandex\.ru|t\.me|vk\.com|vinfaxcar\.ru|ssg\.asia)[^\s<]*)/gi;
        return text.replace(re, m => {
            let href = m;
            if (!/^https?:\/\//i.test(href)) href = 'https://' + href;
            return `<a href="${href}" target="_blank" rel="noopener noreferrer">${m}</a>`;
        });
    }

    function registerSW() {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js').catch(() => {});
        }
    }
});