let db = JSON.parse(localStorage.getItem("otakuJikanPremiumDB")) || [];
let filterState = "all";
let sortState = "default";
let currentCatalogType = "airing"; 
let currentGenreId = ""; // Track selected genre filter
let searchTimeout;
let currentCatalogPage = 1;
let countdownIntervalInstance = null;
let currentScheduleDay = "monday";

// Cache for live search suggestion results to handle Enter key selections
let activeSuggestionsCache = [];

let previousView = "home"; // Remembers the previous view state for the back button

// On page load, initialize the saved theme, restore view state, and recalculate analytics
document.addEventListener("DOMContentLoaded", () => {
    const savedTheme = localStorage.getItem("otakuTrackerTheme") || "default";
    const dropdown = document.getElementById("themeDropdown");
    if (dropdown) dropdown.value = savedTheme;
    changeUiTheme(savedTheme);
    
    // FIX 1: Restore persistent tab synchronization state
    const savedView = localStorage.getItem("otakuTrackerActiveView") || "home";
    switchView(savedView);

    // Setup Keyboard Listener for Enter Key Search Form Submission
    const searchInput = document.getElementById("addTitle");
    if (searchInput) {
        searchInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                executeFirstSuggestionMatch();
            }
        });
    }
});

function switchView(viewName) {
    // 1. Save the previous view state safely
    const currentActive = localStorage.getItem("otakuTrackerActiveView") || "home";
    if (currentActive !== "view-details" && currentActive !== "details") {
        previousView = currentActive;
    }

    // 2. Clear old active classes across your sections
    document.querySelectorAll(".view-section").forEach(sec => sec.classList.remove("active"));
    document.querySelectorAll(".nav-link").forEach(link => link.classList.remove("active"));

    // 3. Activate the chosen view section
    const targetId = viewName.startsWith("view-") ? viewName : `view-${viewName}`;
    const targetSection = document.getElementById(targetId);
    
    if (targetSection) {
        targetSection.classList.add("active");
        localStorage.setItem("otakuTrackerActiveView", targetId);
    }

    // 4. Highlight the top navbar links if matching a primary tab
    const navId = viewName.replace("view-", "");
    const targetNavLink = document.getElementById(`nav-${navId}`);
    if (targetNavLink) {
        targetNavLink.classList.add("active");
    }

    // 5. Fire content loaders based on the targeted view tab
    const cleanViewName = targetId.replace("view-", "");
    if (cleanViewName === 'home') { 
        loadCatalog(currentCatalogType, false); 
    } else if (cleanViewName === 'calendar') {
        loadSchedule(currentScheduleDay);
    } else if (cleanViewName === 'tracker') { 
        renderDashboard(); 
    }
}

    // FIX 1: Save state persistence matrix key
    localStorage.setItem("otakuTrackerActiveView", viewName);

    if (viewName === 'home') { 
        loadCatalog(currentCatalogType, false); 
    } else if (viewName === 'calendar') {
        loadSchedule(currentScheduleDay);
    } else { 
        renderDashboard(); 
    }

/* ==========================================
   FEATURE 1: UI Theme Customization Handler
   ========================================== */
function changeUiTheme(themeName) {
    document.documentElement.setAttribute("data-theme", themeName);
    localStorage.setItem("otakuTrackerTheme", themeName);
}

function toggleCardDropdown(event, idString) {
    event.stopPropagation();
    document.querySelectorAll('.dropdown-menu-content').forEach(el => {
        if (el.id !== idString) el.style.display = 'none';
    });
    const menu = document.getElementById(idString);
    if (menu) {
        menu.style.display = (menu.style.display === 'block') ? 'none' : 'block';
    }
}

function createDropdownMenuHtml(uniqueId, title, totalEp, imageUrl, isAiring, broadDay, broadTime, airedFromStr) {
    const cleanTitle = title.replace(/'/g, "\\'");
    return `
        <div class="dropdown-container">
            <button class="dropdown-trigger-btn" onclick="toggleCardDropdown(event, '${uniqueId}')">Add to Tracker ▼</button>
            <div class="dropdown-menu-content" id="${uniqueId}">
                <button class="wtc-opt" onclick="addAnimeWithStatus(event, '${cleanTitle}', ${totalEp}, '${imageUrl}', ${isAiring}, '${broadDay}', '${broadTime}', '${airedFromStr}', 'Watching')">➕ Watching</button>
                <button class="ptw-opt" onclick="addAnimeWithStatus(event, '${cleanTitle}', ${totalEp}, '${imageUrl}', ${isAiring}, '${broadDay}', '${broadTime}', '${airedFromStr}', 'Plan to Watch')">⏳ Plan to Watch</button>
                <button class="paused-opt" onclick="addAnimeWithStatus(event, '${cleanTitle}', ${totalEp}, '${imageUrl}', ${isAiring}, '${broadDay}', '${broadTime}', '${airedFromStr}', 'Paused')">⏸️ Paused</button>
                <button class="dropped-opt" onclick="addAnimeWithStatus(event, '${cleanTitle}', ${totalEp}, '${imageUrl}', ${isAiring}, '${broadDay}', '${broadTime}', '${airedFromStr}', 'Dropped')">❌ Dropped</button>
                <button class="cmp-opt" onclick="addAnimeWithStatus(event, '${cleanTitle}', ${totalEp}, '${imageUrl}', ${isAiring}, '${broadDay}', '${broadTime}', '${airedFromStr}', 'Completed')">✔️ Completed</button>
            </div>
        </div>
    `;
}

function formatDateString(rawDateStr) {
    if (!rawDateStr) return "TBA Release";
    const dateObj = new Date(rawDateStr);
    if (isNaN(dateObj.getTime())) return "TBA Release";
    return dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function searchAnimeLive(inputElement) {
    const query = inputElement.value.toLowerCase().trim();
    const panel = document.getElementById("suggestionsPanel");
    clearTimeout(searchTimeout);
    panel.innerHTML = "";
    activeSuggestionsCache = [];

    if (query === "") { panel.style.display = "none"; return; }

    searchTimeout = setTimeout(() => {
        const apiUrl = 'https://api.jikan.moe/v4/anime?q=' + encodeURIComponent(query) + '&limit=10';
        fetch(apiUrl)
            .then(res => res.json())
            .then(json => {
                const animeArray = json.data || [];
                panel.style.display = "block";

                // FIX 3: Display visual search feedback when empty array is returned
                if (animeArray.length === 0) {
                    panel.innerHTML = '<div class="empty-text" style="padding: 15px;">No matches found. Check your spelling!</div>';
                    return;
                }

                activeSuggestionsCache = animeArray; // Cache data array structures

                animeArray.forEach((anime, idx) => {
                    const div = document.createElement("div");
                    div.className = "suggestion-item";
                    div.onclick = (e) => e.stopPropagation();

                    const totalEp = anime.episodes || 0;
                    const imageUrl = anime.images.jpg.image_url;
                    
                    const isAiring = anime.airing ? true : false;
                    const broadDay = anime.broadcast && anime.broadcast.day ? anime.broadcast.day : null;
                    const broadTime = anime.broadcast && anime.broadcast.time ? anime.broadcast.time : null;
                    const airedFromStr = anime.aired && anime.aired.from ? anime.aired.from : "";

                    const uniqueId = `dropdown-search-${idx}-${anime.mal_id}`;
                    const menuHtml = createDropdownMenuHtml(uniqueId, anime.title, totalEp, imageUrl, isAiring, broadDay, broadTime, airedFromStr);

                    let isFinished = anime.status === "Finished Airing";
                    let statusText = isFinished ? "Completed" : "Airing";
                    let totalDisplay = totalEp > 0 ? totalEp : "?";
                    let airedCount = isFinished ? totalEp : getAiredEpisodesCount(airedFromStr, totalEp);

                    let metaDisplay = `${statusText} (${airedCount}/${totalDisplay}) Ep`;

                    if (!isAiring && airedFromStr && anime.status === "Not yet aired") {
                        metaDisplay = "Starts: " + formatDateString(airedFromStr);
                    }

                    div.innerHTML = `
                        <div class="suggestion-left" onclick="addAnimeWithStatus(null, '${anime.title.replace(/'/g, "\\'")}', ${totalEp}, '${imageUrl}', ${isAiring}, '${broadDay}', '${broadTime}', '${airedFromStr}', 'Watching')">
                            <img src="${imageUrl}">
                            <div class="suggestion-details">
                                <span class="suggestion-title">${anime.title}</span>
                                <span class="suggestion-meta">${metaDisplay}</span>
                            </div>
                        </div>
                        <div style="width: 130px; flex-shrink: 0;">
                            ${menuHtml}
                        </div>
                    `;
                    panel.appendChild(div);
                });
            }).catch(err => {
                console.error(err);
                panel.style.display = "block";
                panel.innerHTML = '<div class="empty-text" style="padding: 15px; color: var(--accent-color);">API busy. Try again shortly.</div>';
            });
    }, 400);
}

// FIX 3: Keyboard action matching selection deployment engine routing 
function executeFirstSuggestionMatch() {
    if (activeSuggestionsCache && activeSuggestionsCache.length > 0) {
        const topAnime = activeSuggestionsCache[0];
        const totalEp = topAnime.episodes || 0;
        const imageUrl = topAnime.images.jpg.image_url;
        const isAiring = topAnime.airing ? true : false;
        const broadDay = topAnime.broadcast && topAnime.broadcast.day ? topAnime.broadcast.day : null;
        const broadTime = topAnime.broadcast && topAnime.broadcast.time ? topAnime.broadcast.time : null;
        const airedFromStr = topAnime.aired && topAnime.aired.from ? topAnime.aired.from : "";
        
        addAnimeWithStatus(null, topAnime.title, totalEp, imageUrl, isAiring, broadDay, broadTime, airedFromStr, 'Watching');
    }
}

/* ==========================================
   FEATURE 2: Genre Categorization Filtering
   ========================================== */
function selectGenre(genreId, buttonElement) {
    document.querySelectorAll(".genre-tag").forEach(tag => tag.classList.remove("active"));
    buttonElement.classList.add("active");
    currentGenreId = genreId;
    loadCatalog(currentCatalogType, false);
}

function loadCatalog(filterType, isAppend = false) {
    if (!isAppend) {
        currentCatalogPage = 1;
        currentCatalogType = filterType;
    }
    
    document.querySelectorAll(".cat-btn").forEach(btn => btn.classList.remove("active"));
    const activeBtn = document.getElementById('cat-' + (currentCatalogType === 'bypopularity' ? 'trending' : currentCatalogType)) || document.getElementById('cat-airing');
    if(activeBtn) activeBtn.classList.add("active");

    const display = document.getElementById("catalogDisplay");
    if (!isAppend) display.innerHTML = '<div class="loading-msg">Loading Live Catalog...</div>';

    let url = '';
    if (currentGenreId !== "") {
        url = 'https://api.jikan.moe/v4/anime?limit=25&page=' + currentCatalogPage + '&genres=' + currentGenreId;
        if (currentCatalogType === 'airing' || currentCatalogType === 'upcoming') { 
            url += '&status=' + (currentCatalogType === 'airing' ? 'airing' : 'upcoming'); 
        } else if (currentCatalogType === 'bypopularity') { 
            url += '&order_by=popularity'; 
        } else if (currentCatalogType === 'favorite') {
            url += '&order_by=favorites&sort=desc';
        }
    } else {
        url = 'https://api.jikan.moe/v4/top/anime?limit=25&page=' + currentCatalogPage;
        if (currentCatalogType === 'airing' || currentCatalogType === 'upcoming') { 
            url += '&filter=' + currentCatalogType; 
        } else if (currentCatalogType === 'bypopularity') { 
            url += '&filter=bypopularity'; 
        } else if (currentCatalogType === 'favorite') {
            url += '&filter=favorite';
        }
    }

    fetch(url)
        .then(res => res.json())
        .then(json => {
            if (!isAppend) display.innerHTML = "";
            
            const oldBtn = document.getElementById("loadMoreBtn");
            if (oldBtn) oldBtn.remove();

            let list = json.data || [];
            
            if (currentCatalogType === 'upcoming') {
                const currentYear = new Date().getFullYear();
                list = list.filter(anime => {
                    const releaseStr = anime.aired && anime.aired.from ? anime.aired.from : "";
                    if (!releaseStr) return true; 
                    const releaseYear = new Date(releaseStr).getFullYear();
                    return !isNaN(releaseYear) && releaseYear <= currentYear;
                });
            }

            const visibleList = list.slice(0, 12);

            if (visibleList.length === 0) {
                display.innerHTML = '<div class="empty-text">No matching entries found for this cycle.</div>';
                return;
            }

            visibleList.forEach((anime, idx) => {
                const card = document.createElement("div");
                card.className = "catalog-card";
                const totalEp = anime.episodes || 0;
                const imageUrl = anime.images.jpg.image_url;
                
                const isAiring = anime.airing ? true : false;
                const broadDay = anime.broadcast && anime.broadcast.day ? anime.broadcast.day : null;
                const broadTime = anime.broadcast && anime.broadcast.time ? anime.broadcast.time : null;
                const airedFromStr = anime.aired && anime.aired.from ? anime.aired.from : "";

                const uniqueId = `dropdown-home-${idx}-${anime.mal_id}`;
                const menuHtml = createDropdownMenuHtml(uniqueId, anime.title, totalEp, imageUrl, isAiring, broadDay, broadTime, airedFromStr);

                let isFinished = anime.status === "Finished Airing";
                let statusText = isFinished ? "Completed" : "Airing";
                let totalDisplay = totalEp > 0 ? totalEp : "?";
                let airedCount = isFinished ? totalEp : getAiredEpisodesCount(airedFromStr, totalEp);

                let catalogMetaBadge = `${statusText} (${airedCount}/${totalDisplay}) Ep`;

                let countdownHtml = "";
                if (!isFinished && isAiring && broadDay && broadTime) {
                    const trackingCd = getCountdownString(broadDay, broadTime, airedFromStr);
                    countdownHtml = `<div class="airing-schedule-badge" data-day="${broadDay}" data-time="${broadTime}" data-premiered="${airedFromStr}" style="margin: 4px 0; font-size: 11px; color: #3effa2;">⏳ ${trackingCd}</div>`;
                }

                if (currentCatalogType === 'upcoming') {
                    catalogMetaBadge = "🗓️ " + formatDateString(airedFromStr);
                    countdownHtml = "";
                }

                card.innerHTML = `
    <img src="${imageUrl}" onclick="openAnimeDetails(${anime.mal_id})" style="cursor: pointer;">
    <div class="catalog-info">
        <div class="catalog-title" onclick="openAnimeDetails(${anime.mal_id})" style="cursor: pointer; text-decoration: none;">${anime.title}</div>
        ${countdownHtml}
        <div class="catalog-meta">${catalogMetaBadge}</div>
        ${menuHtml}
    </div>`;
                display.appendChild(card);
            });

            if (list.length > 12) {
                const loadBtn = document.createElement("button");
                loadBtn.id = "loadMoreBtn";
                loadBtn.innerText = "Load More Anime";
                loadBtn.style = "grid-column: 1/-1; margin-top: 20px; padding: 12px; background: #2b2c3a; color: white; border: none; border-radius: 5px; font-weight: bold; cursor: pointer; text-align: center;";
                loadBtn.onclick = () => {
                    currentCatalogPage++;
                    loadCatalog(currentCatalogType, true);
                };
                display.appendChild(loadBtn);
            }
            startLiveUiTicking();
        }).catch(err => { display.innerHTML = '<div class="empty-text">Rate limit hit. Wait a few seconds and try again!</div>'; });
}

function loadSchedule(day) {
    currentScheduleDay = day;
    document.querySelectorAll(".day-btn").forEach(btn => btn.classList.remove("active"));
    const activeBtn = document.getElementById('day-' + day);
    if(activeBtn) activeBtn.classList.add("active");

    const display = document.getElementById("calendarDisplay");
    display.innerHTML = '<div class="loading-msg">Fetching JST Broadcasts for ' + day.toUpperCase() + '...</div>';

    const scheduleUrl = 'https://api.jikan.moe/v4/schedules?filter=' + day;
    fetch(scheduleUrl)
        .then(res => res.json())
        .then(json => {
            display.innerHTML = "";
            const list = json.data || [];
            
            if(list.length === 0) {
                display.innerHTML = '<div class="empty-text">No scheduled anime found for this day.</div>';
                return;
            }

            list.forEach((anime, idx) => {
                const card = document.createElement("div");
                card.className = "catalog-card";
                const totalEp = anime.episodes || 0;
                const imageUrl = anime.images.jpg.image_url;
                
                const broadDay = anime.broadcast && anime.broadcast.day ? anime.broadcast.day : null;
                const broadTime = anime.broadcast && anime.broadcast.time ? anime.broadcast.time : null;
                const airedFromStr = anime.aired && anime.aired.from ? anime.aired.from : "";
                
                const uniqueId = `dropdown-sched-${idx}-${anime.mal_id}`;
                const menuHtml = createDropdownMenuHtml(uniqueId, anime.title, totalEp, imageUrl, true, broadDay, broadTime, airedFromStr);
                const trackingCd = getCountdownString(broadDay, broadTime, airedFromStr);

                card.innerHTML = `
    <img src="${imageUrl}" onclick="openAnimeDetails(${anime.mal_id})" style="cursor: pointer;">
    <div class="catalog-info">
        <div class="catalog-title" onclick="openAnimeDetails(${anime.mal_id})" style="cursor: pointer;">${anime.title}</div>
        <div class="catalog-meta" style="color: #3effa2;">Time: ${broadTime || 'N/A'} JST</div>
        <div class="airing-schedule-badge" data-day="${broadDay}" data-time="${broadTime}" data-premiered="${airedFromStr}" style="margin:0; font-size:10px;">⏳ ${trackingCd}</div>
        <div style="margin-top: 5px; width: 100%;">
            ${menuHtml}
        </div>
    </div>`;
                display.appendChild(card);
            });
            // FIX 2: Explicit initialization loop call to anchor ticking triggers inside the template
            startLiveUiTicking();
        })
        .catch(err => { display.innerHTML = '<div class="empty-text">Jikan API busy. Wait a moment and click tab again!</div>'; });
}

function addAnimeWithStatus(event, title, totalEp, imageUrl, isAiring, broadDay, broadTime, airedFromStr, targetStatus) {
    if (event) {
        event.stopPropagation();
    }
    document.querySelectorAll('.dropdown-menu-content').forEach(el => el.style.display = 'none');

    if (db.some(a => a.title.toLowerCase() === title.toLowerCase())) { 
        alert("Already tracking this show!"); 
        return; 
    }

    // SANITY CHECK: Override direct status bypass if ongoing anime is added as completed
    let finalStatus = targetStatus;
    if (finalStatus === "Completed" && isAiring) {
        const totalAiredSoFar = getAiredEpisodesCount(airedFromStr, totalEp);
        if (totalEp === 0 || totalAiredSoFar < totalEp) {
            alert(`"${title}" hasn't finished broadcasting! Defaulting status to "Watching" instead.`);
            finalStatus = "Watching";
        }
    }
    
    db.push({ 
        id: Date.now(), 
        title: title, 
        status: finalStatus, // Use verified safety status
        currentEp: 0, 
        totalEp: totalEp, 
        image: imageUrl,
        score: 0,
        notes: "",
        isAiring: isAiring,
        broadcastDay: broadDay,
        broadcastTime: broadTime,
        premieredDate: airedFromStr
    });
    
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
    
    const inp = document.getElementById("addTitle");
    if (inp) inp.value = "";
    document.getElementById("suggestionsPanel").style.display = "none";
    activeSuggestionsCache = [];
    
    const currentView = localStorage.getItem("otakuTrackerActiveView") || "home";
    if (currentView === 'tracker') {
        renderDashboard();
    } else if (currentView === 'home') {
        loadCatalog(currentCatalogType, false);
    } else if (currentView === 'calendar') {
        loadSchedule(currentScheduleDay);
    }
    
    alert(`Added ${title} directly to your "${finalStatus}" list!`);
}

function updateEpisode(id, change) {
    db = db.map(a => {
        if (a.id === id) {
            let n = a.currentEp + change;
            if (n < 0) n = 0;

            // Determine what the current real-world ceiling is
            const isFinished = a.status === "Completed" || a.status === "Finished Airing";
            const maxAllowedCurrently = (a.isAiring && !isFinished) 
                ? getAiredEpisodesCount(a.premieredDate, a.totalEp) 
                : (a.totalEp > 0 ? a.totalEp : Infinity);

            // Clamp progress to what has actually been broadcasted so far
            if (n > maxAllowedCurrently) {
                // Optional: Alert the user they are trying to watch the future
                alert(`Hold on! Episode ${n} hasn't aired yet. Currently available: ${maxAllowedCurrently}`);
                return a; 
            }

            a.currentEp = n;

            // Only mark as Completed if they hit the true final episode of a finished show
            if (a.totalEp > 0 && a.currentEp === a.totalEp) {
                a.status = "Completed";
            }
        }
        return a;
    });
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
    renderDashboard();
}

function jumpToEpisode(id) {
    const anime = db.find(a => a.id === id);
    if (!anime) return;
    
    const displayTotal = anime.totalEp > 0 ? anime.totalEp : "any";
    const userInp = prompt(`Enter the episode you are currently on (Max: ${displayTotal}):`, anime.currentEp);
    
    if (userInp === null) return; 
    
    let newEp = parseInt(userInp, 10);
    if (isNaN(newEp) || newEp < 0) {
        alert("Please enter a valid number.");
        return;
    }
    
    const isFinished = anime.status === "Completed" || anime.status === "Finished Airing";
    const maxAllowedCurrently = (anime.isAiring && !isFinished) 
        ? getAiredEpisodesCount(anime.premieredDate, anime.totalEp) 
        : (anime.totalEp > 0 ? anime.totalEp : Infinity);
    
    if (newEp > maxAllowedCurrently) {
        alert(`Hold on! Episode ${newEp} hasn't aired yet. Currently available: ${maxAllowedCurrently}`);
        return;
    }
    
    db = db.map(a => {
        if (a.id === id) {
            a.currentEp = newEp;
            
            // Only flag as completed if it passes both constraints: hitting maximum ep AND show has fully finished broadcasting
            if (a.totalEp > 0 && a.currentEp === a.totalEp) {
                const totalAiredSoFar = getAiredEpisodesCount(a.premieredDate, a.totalEp);
                if (a.isAiring && totalAiredSoFar < a.totalEp) {
                    // Safety protection rule if values align weirdly
                    a.status = "Watching";
                } else {
                    a.status = "Completed";
                }
            }
        }
        return a;
    });
    
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
    renderDashboard();
}

function rotateStatus(id) {
    const states = ["Watching", "Plan to Watch", "Paused", "Dropped", "Completed"];
    db = db.map(a => { 
        if (a.id === id) { 
            let nextIndex = (states.indexOf(a.status) + 1) % 5;
            let nextStatus = states[nextIndex];
            
            // Check if the show is still actively airing in the real world
            const isFinishedAiring = a.status === "Completed" || a.status === "Finished Airing"; // standard API flag fallback
            const totalAiredSoFar = getAiredEpisodesCount(a.premieredDate, a.totalEp);
            const isStillAiringRealWorld = a.isAiring && (a.totalEp === 0 || totalAiredSoFar < a.totalEp);

            // If it's still airing, skip "Completed" and jump straight back to "Watching"
            if (nextStatus === "Completed" && isStillAiringRealWorld) {
                alert(`"${a.title}" is currently still airing new episodes! You cannot mark it as Completed yet.`);
                nextStatus = "Watching"; 
            }
            
            a.status = nextStatus; 
        } 
        return a; 
    });
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
    renderDashboard();
}

function removeCard(id) {
    db = db.filter(a => a.id !== id);
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
    renderDashboard();
}

function setFilter(type) {
    filterState = type;
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove('active'));
    
    const activeTabId = type === 'Plan to Watch' ? 'tab-PlanToWatch' : 'tab-' + type;
    const targetElement = document.getElementById(activeTabId);
    if (targetElement) targetElement.classList.add("active");
    
    renderDashboard();
}

function changeSortState(val) {
    sortState = val;
    renderDashboard();
}

function saveCardRating(id, val) {
    db = db.map(a => { if (a.id === id) { a.score = parseInt(val, 10); } return a; });
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
    calculateWatchlistAnalytics(); 
}

function saveCardNotes(id, val) {
    db = db.map(a => { if (a.id === id) { a.notes = val; } return a; });
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
}

/* ==========================================
   FEATURE 3: Statistical Insight Analytics
   ========================================== */
function calculateWatchlistAnalytics() {
    const totalCount = db.length;
    const completedCount = db.filter(a => a.status === "Completed").length;
    
    let totalMinutesTracked = 0;
    let scoredShowsCount = 0;
    let accumulatedScoreSum = 0;

    db.forEach(a => {
        totalMinutesTracked += (a.currentEp * 24);
        if (a.score && a.score > 0) {
            scoredShowsCount++;
            accumulatedScoreSum += a.score;
        }
    });

    const days = Math.floor(totalMinutesTracked / 1440);
    const hours = Math.floor((totalMinutesTracked % 1440) / 60);
    const meanScore = scoredShowsCount > 0 ? (accumulatedScoreSum / scoredShowsCount).toFixed(1) : "0.0";

    const sTotal = document.getElementById("stat-total");
    const sTime = document.getElementById("stat-time");
    const sMean = document.getElementById("stat-mean");
    const sCompleted = document.getElementById("stat-completed");

    if (sTotal) sTotal.innerText = totalCount;
    if (sTime) sTime.innerText = `${days}d ${hours}h`;
    if (sMean) sMean.innerText = meanScore;
    if (sCompleted) sCompleted.innerText = completedCount;
}

/* ==========================================
   FEATURE 4: Watchlist Data Backup Options
   ========================================== */
function exportWatchlistJson() {
    if (db.length === 0) {
        alert("Your watchlist is currently empty. Nothing to export!");
        return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(db, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", "otakustream_backup.json");
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
}

function importWatchlistJson(fileInput) {
    const selectedFile = fileInput.files[0];
    if (!selectedFile) return;

    const fileReader = new FileReader();
    fileReader.onload = function(event) {
        try {
            const parsedArray = JSON.parse(event.target.result);
            if (Array.isArray(parsedArray)) {
                if (confirm("Would you like to merge this import file with your existing tracker database? (Cancel to overwrite completely)")) {
                    const filteredNewItems = parsedArray.filter(newItem => !db.some(existingItem => existingItem.title.toLowerCase() === newItem.title.toLowerCase()));
                    db = db.concat(filteredNewItems);
                } else {
                    db = parsedArray;
                }
                localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
                renderDashboard();
                alert("Watchlist uploaded successfully!");
            } else {
                alert("Invalid format detected. Backup needs to be a standard structural tracking list array.");
            }
        } catch (error) {
            alert("Error parsing file. Please make sure this file is a valid .json architecture backup configuration.");
        }
        fileInput.value = ""; 
    };
    fileReader.readAsText(selectedFile);
}

function getCountdownString(dayOfWeek, timeString, premieredDateStr = "") {
    if (!dayOfWeek || !timeString) return "Scheduling unknown";
    
    const daysMap = { "sundays": 0, "mondays": 1, "tuesdays": 2, "wednesdays": 3, "thursdays": 4, "fridays": 5, "saturdays": 6 };
    const targetDayNum = daysMap[dayOfWeek.toLowerCase().trim()];
    if (targetDayNum === undefined) return "Airing Live";

    const timeParts = timeString.split(':');
    const targetHours = parseInt(timeParts[0], 10);
    const targetMinutes = parseInt(timeParts[1], 10);

    const now = new Date();
    const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
    const jstNow = new Date(utc + (3600000 * 9)); 

    let targetDate = new Date(jstNow);
    targetDate.setHours(targetHours, targetMinutes, 0, 0);

    let dayDifference = targetDayNum - jstNow.getDay();
    if (dayDifference < 0 || (dayDifference === 0 && jstNow > targetDate)) {
        dayDifference += 7;
    }
    targetDate.setDate(targetDate.getDate() + dayDifference);

    const timeRemainingMs = targetDate - jstNow;
    if (timeRemainingMs <= 0) return "New Ep Airing Now!";

    const totalSecs = Math.floor(timeRemainingMs / 1000);
    const days = Math.floor(totalSecs / 86400);
    const hours = Math.floor((totalSecs % 86400) / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    let computedNextEpNum = 1; 
    if (premieredDateStr) {
        const premiereDate = new Date(premieredDateStr);
        if (!isNaN(premiereDate.getTime())) {
            const timeDiffFromPremiere = targetDate.getTime() - premiereDate.getTime();
            if (timeDiffFromPremiere > 0) {
                const weeksElapsed = Math.floor(timeDiffFromPremiere / (1000 * 60 * 60 * 24 * 7));
                computedNextEpNum = weeksElapsed + 1;
            }
        }
    }

    let countdownResult = `Next Ep ${computedNextEpNum}: `;
    if (days > 0) countdownResult += `${days}d `;
    if (hours > 0 || days > 0) countdownResult += `${hours}h `;
    countdownResult += `${mins}m ${secs}s`;

    return countdownResult;
}

function startLiveUiTicking() {
    if (countdownIntervalInstance) clearInterval(countdownIntervalInstance);
    
    countdownIntervalInstance = setInterval(() => {
        const badges = document.querySelectorAll(".airing-schedule-badge[data-day]");
        if (badges.length === 0) {
            clearInterval(countdownIntervalInstance);
            return;
        }
        badges.forEach(badge => {
            const day = badge.getAttribute("data-day");
            const time = badge.getAttribute("data-time");
            const premiered = badge.getAttribute("data-premiered") || "";
            badge.innerText = "⏳ " + getCountdownString(day, time, premiered);
        });
    }, 1000);
}

function renderDashboard() {
    const container = document.getElementById("gridDisplay");
    if (!container) return;
    container.innerHTML = "";
    
    calculateWatchlistAnalytics();

    let processedList = db.filter(a => filterState === "all" || a.status === filterState);
    
    /* ==========================================
       FEATURE 5: Active Sorting Algorithm Handler
       ========================================== */
    if (sortState === "title") {
        processedList.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortState === "rating") {
        processedList.sort((a, b) => (b.score || 0) - (a.score || 0));
    } else if (sortState === "progress") {
        processedList.sort((a, b) => b.currentEp - a.currentEp);
    } else if (sortState === "default") {
        processedList.sort((a, b) => a.id - b.id);
    }
    
    if (processedList.length === 0) { container.innerHTML = '<div class="empty-text">No anime tracked here.</div>'; return; }

    processedList.forEach(a => {
        const card = document.createElement("div");
        card.className = "anime-card";
        card.style.alignItems = "flex-start"; 
        
        const displayTotal = a.totalEp > 0 ? a.totalEp : "?";
        const isFinished = a.status === "Completed" || a.status === "Finished Airing";
        const statusText = isFinished ? "Completed" : "Airing";
        const airedCount = isFinished && a.totalEp > 0 ? a.totalEp : getAiredEpisodesCount(a.premieredDate, a.totalEp);

        // FIX 4: Interactive continuous glowing progress styling logic override matrix
        let pct = 0;
        let progressStyleOverride = "";
        
        if (a.totalEp > 0) {
            pct = (a.currentEp / a.totalEp) * 100;
        } else if (a.currentEp > 0) {
            pct = 100;
            progressStyleOverride = "background: linear-gradient(90deg, #ff79c6 0%, var(--accent-color) 50%, #66fcf1 100%); box-shadow: 0 0 8px var(--accent-color); animation: pulse 2s infinite alternate;";
        }

        const currentScore = a.score || 0;
        const currentNotes = a.notes || "";

        let airingScheduleHTML = "";
        if (a.isAiring && a.broadcastDay && a.broadcastTime) {
            const initialCountdown = getCountdownString(a.broadcastDay, a.broadcastTime, a.premieredDate || "");
            airingScheduleHTML = `<div class="airing-schedule-badge" data-day="${a.broadcastDay}" data-time="${a.broadcastTime}" data-premiered="${a.premieredDate || ''}">⏳ ${initialCountdown}</div>`;
        }

        const cssBadgeClass = a.status.toLowerCase().replace(/\s+/g, '-');

        // Extract the original MAL ID number from the tracked show data to feed the engine
const rawIdMatch = a.image.match(/\/anime\/(\d+)/);
const resolvedMalId = rawIdMatch ? rawIdMatch[1] : 0;

card.innerHTML = `
    <img src="${a.image}" class="card-thumb" onclick="${resolvedMalId ? `openAnimeDetails(${resolvedMalId})` : "alert('Detailed view unavailable for this custom entry')"}" style="height: 140px; cursor: pointer;">
    <div class="card-details" style="height: auto; gap: 8px;">
        <div>
            <div class="card-header">
                <div class="anime-title" onclick="${resolvedMalId ? `openAnimeDetails(${resolvedMalId})` : "alert('Detailed view unavailable for this custom entry')"}" style="cursor: pointer;">${a.title}</div>
                        <button class="status-badge ${cssBadgeClass}">${a.status}</button>
                    </div>
                    ${airingScheduleHTML}
                   <div class="episode-module" style="margin-top: 8px;">
    <div class="counter-row">
        <button class="ep-btn ep-minus">-</button>
        <span class="ep-count" style="cursor: pointer; text-decoration: underline dotted; min-width: 45px; text-align: center;" title="Click to jump to episode">
            ${statusText} (${airedCount}/${displayTotal}) | My Ep: ${a.currentEp}
        </span>
        <button class="ep-btn ep-plus">+</button>
    </div>
    <div class="progress-bar-track">
        <div class="progress-fill" style="width:${pct}%; ${progressStyleOverride}"></div>
    </div>
</div>
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 8px; font-size: 12px; color: #aaa;">
                        <span>Score:</span>
                        <select class="score-selector" style="background-color: #111217; color: white; border: 1px solid #333; padding: 2px 4px; border-radius: 4px; font-size: 11px; outline: none; cursor: pointer;">
                            <option value="0" ${currentScore === 0 ? 'selected' : ''}>Unrated</option>
                            ${[1,2,3,4,5,6,7,8,9,10].map(n => `<option value="${n}" ${currentScore === n ? 'selected' : ''}>⭐ ${n}</option>`).join('')}
                        </select>
                    </div>
                    <textarea class="notes-field" placeholder="Add personal notes..." style="width: 100%; height: 35px; background-color: #111217; color: white; border: 1px solid #333; border-radius: 4px; margin-top: 8px; padding: 4px; font-size: 11px; resize: none; outline: none; box-sizing: border-box;">${currentNotes}</textarea>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                    <button class="delete-btn" style="margin: 0; align-self: center;">Delete</button>
                </div>
            </div>
        `;
        
        card.querySelector('.status-badge').onclick = () => rotateStatus(a.id);
        card.querySelector('.ep-minus').onclick = () => updateEpisode(a.id, -1);
        card.querySelector('.ep-plus').onclick = () => updateEpisode(a.id, 1);
        card.querySelector('.ep-count').onclick = () => jumpToEpisode(a.id);
        card.querySelector('.delete-btn').onclick = () => removeCard(a.id);
        card.querySelector('.score-selector').onchange = (e) => saveCardRating(a.id, e.target.value);
        card.querySelector('.notes-field').oninput = (e) => saveCardNotes(a.id, e.target.value);

        container.appendChild(card);
    });

    startLiveUiTicking();
}

document.addEventListener("click", (e) => { 
    if (!e.target.classList.contains('dropdown-trigger-btn')) {
        document.querySelectorAll('.dropdown-menu-content').forEach(el => el.style.display = 'none');
    }
    if (e.target.id !== "addTitle" && !e.target.closest('.suggestions-panel')) {
        document.getElementById("suggestionsPanel").style.display = "none"; 
    }
});

function getAiredEpisodesCount(airedFromStr, totalEp) {
    if (!airedFromStr) return 1;
    const premiereDate = new Date(airedFromStr);
    if (isNaN(premiereDate.getTime())) return 1;
    
    const now = new Date();
    const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
    const jstNow = new Date(utc + (3600000 * 9));
    
    const timeDiff = jstNow.getTime() - premiereDate.getTime();
    if (timeDiff <= 0) return 0; 
    
    const weeksElapsed = Math.floor(timeDiff / (1000 * 60 * 60 * 24 * 7));
    const calculatedCurrent = weeksElapsed + 1;
    
    if (totalEp > 0 && calculatedCurrent > totalEp) {
        return totalEp;
    }
    return calculatedCurrent;
}

// Function to handle the back button click safely
function goBackToPreviousView() {
    switchView(previousView);
}
// Function to fetch and display extensive anime details
function openAnimeDetails(malId) {
    // Switch to details section immediately
    switchView("details");
    
    const detailsContainer = document.getElementById("detailsDisplayContent");
    if (!detailsContainer) return;
    
    // Show a clean loading state
    detailsContainer.innerHTML = '<div class="loading-msg">Fetching detailed info hub data...</div>';
    
    // Fetch individual show information by MAL ID
    fetch(`https://api.jikan.moe/v4/anime/${malId}`)
        .then(res => res.json())
        .then(json => {
            const anime = json.data;
            if (!anime) {
                detailsContainer.innerHTML = '<div class="empty-text">Failed to load details. Try again.</div>';
                return;
            }
            
            // Extract attributes safely with fallbacks
            const title = anime.title || "Unknown Title";
            const synopsis = anime.synopsis || "No synopsis available for this title.";
            const imageUrl = anime.images.jpg.large_image_url || anime.images.jpg.image_url;
            const score = anime.score ? `⭐ ${anime.score}` : "Unrated";
            const episodes = anime.episodes ? `${anime.episodes} Ep` : "? Ep";
            const status = anime.status || "Unknown Status";
            const studios = anime.studios && anime.studios.length > 0 ? anime.studios.map(s => s.name).join(", ") : "N/A";
            const genres = anime.genres && anime.genres.length > 0 ? anime.genres.map(g => g.name).join(", ") : "N/A";
            
            // Build a responsive, beautiful details layout wrapper
            detailsContainer.innerHTML = `
                <div style="display: flex; flex-wrap: wrap; gap: 30px; background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 8px; padding: 25px; margin-top: 10px;">
                    <div style="flex: 1; min-width: 250px; max-width: 300px; text-align: center;">
                        <img src="${imageUrl}" style="width: 100%; border-radius: 6px; box-shadow: 0 4px 10px rgba(0,0,0,0.5); margin-bottom: 15px;">
                        <div style="font-size: 18px; font-weight: bold; color: var(--accent-color); margin-bottom: 8px;">${score}</div>
                        <div style="font-size: 14px; margin-bottom: 5px; color: var(--text-main);"><strong>Status:</strong> ${status}</div>
                        <div style="font-size: 14px; margin-bottom: 5px; color: var(--text-main);"><strong>Episodes:</strong> ${episodes}</div>
                    </div>
                    <div style="flex: 2; min-width: 300px; display: flex; flex-direction: column; gap: 15px;">
                        <h1 style="margin: 0; font-size: 28px; color: var(--text-main);">${title}</h1>
                        <div style="font-size: 14px; color: var(--text-muted);">
                            <span style="margin-right: 15px;"><strong>Studios:</strong> ${studios}</span>
                            <span><strong>Genres:</strong> ${genres}</span>
                        </div>
                        <hr style="border: 0; border-top: 1px solid var(--border-color); margin: 5px 0;">
                        <div>
                            <h3 style="margin: 0 0 8px 0; color: var(--text-main); font-size: 18px;">Synopsis</h3>
                            <p style="margin: 0; font-size: 14px; line-height: 1.6; color: var(--text-main); text-align: justify;">${synopsis}</p>
                        </div>
                    </div>
                </div>
            `;
        })
        .catch(err => {
            console.error(err);
            detailsContainer.innerHTML = '<div class="empty-text">Rate limit hit or connection failed. Try again shortly.</div>';
        });
}
