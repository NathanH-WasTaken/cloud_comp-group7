async function fetchAnime(request = fetch) {
    const response = await request('/api/anime');
    if (!response.ok) {
        throw new Error(`Anime API returned ${response.status}`);
    }
    const records = await response.json();
    if (!Array.isArray(records)) {
        throw new Error('Anime API returned invalid data');
    }
    return records;
}

function filterAnime(animeList, searchTerm = '', selectedGenre = 'All') {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const normalizedGenre = selectedGenre.trim().toLowerCase();

    return animeList.filter((anime) => {
        const titleMatches = anime.title.toLowerCase().includes(normalizedSearch);
        const genreMatches = normalizedGenre === 'all'
            || anime.genre.toLowerCase() === normalizedGenre;

        return titleMatches && genreMatches;
    });
}

function createAnimeCard(anime) {
    const card = document.createElement('article');
    card.className = 'anime-card';

    const media = document.createElement('div');
    media.className = 'anime-card-media';

    if (anime.image) {
        const image = document.createElement('img');
        image.src = anime.image;
        image.alt = `${anime.title} artwork`;
        image.loading = 'lazy';
        media.appendChild(image);
    } else {
        const placeholder = document.createElement('span');
        placeholder.className = 'anime-placeholder';
        placeholder.setAttribute('aria-hidden', 'true');
        placeholder.textContent = anime.title.charAt(0);
        media.appendChild(placeholder);
    }

    const content = document.createElement('div');
    content.className = 'anime-card-content';

    const genre = document.createElement('p');
    genre.className = 'anime-genre';
    genre.textContent = anime.genre;

    const title = document.createElement('h2');
    title.textContent = anime.title;

    const description = document.createElement('p');
    description.className = 'anime-description';
    description.textContent = anime.description;

    content.append(genre, title, description);
    card.append(media, content);

    return card;
}

async function initializeSearch() {
    const searchInput = document.querySelector('#anime-search');
    const genreSelect = document.querySelector('#genre-filter');
    const resultsContainer = document.querySelector('#search-results');
    const resultsSummary = document.querySelector('#results-summary');
    const emptyState = document.querySelector('#empty-state');

    if (!searchInput || !genreSelect || !resultsContainer || !resultsSummary || !emptyState) {
        return;
    }

    let animeData = [];

    function updateResults() {
        const matches = filterAnime(animeData, searchInput.value, genreSelect.value);
        resultsContainer.replaceChildren(...matches.map(createAnimeCard));

        const resultLabel = matches.length === 1 ? 'anime' : 'anime titles';
        resultsSummary.textContent = `${matches.length} ${resultLabel} found`;
        emptyState.hidden = matches.length !== 0;
    }

    searchInput.addEventListener('input', updateResults);
    genreSelect.addEventListener('change', updateResults);
    resultsSummary.textContent = 'Loading anime...';
    try {
        animeData = await fetchAnime();
        updateResults();
    } catch (error) {
        resultsSummary.textContent = 'Unable to load anime. Please try again later.';
        emptyState.hidden = true;
        console.error('Unable to load anime', error);
    }
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeSearch);
    } else {
        initializeSearch();
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { fetchAnime, filterAnime };
}
