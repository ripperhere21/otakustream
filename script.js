let db = JSON.parse(localStorage.getItem("otakuJikanPremiumDB")) || [];
let filterState = "all";
let sortState = "default";
let currentCatalogType = "airing"; 
let searchTimeout;
let currentCatalogPage = 1;
let countdownIntervalInstance = null;
let currentScheduleDay = "monday";

function switchView(viewName) {
    document.querySelectorAll(".view-section").forEach(sec => sec.classList.remove("active"));
    document.querySelectorAll(".nav-link").forEach(link => link.classList.remove("active"));
    document.getElementById('view-' + viewName).classList.add("active");
    document.getElementById('nav-' + viewName).classList.add("active");
    if (viewName === 'home') { 
        loadCatalog(currentCatalogType, false); 
    } else if (viewName === 'calendar') {
        loadSchedule(currentScheduleDay);
    } else { 
        renderDashboard(); 
    }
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
    if (query === "") { panel.style.display = "none"; return; }

    searchTimeout = setTimeout(() => {
        // Querying for 10 entries to provide a rich list to display within the viewport
        const apiUrl = 'https://api.jikan.moe/v4/anime?q=' + encodeURIComponent(query) + '&limit=10';
        fetch(apiUrl)
            .then(res => res.json())
            .then(json => {
                const animeArray = json.data || [];
                if (animeArray.length > 0) {
                    panel.style.display = "block";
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
                        
                        let metaDisplay = (totalEp > 0 ? totalEp + ' Ep' : 'Airing');
                        if (!isAiring && airedFromStr) {
                            metaDisplay = "Starts: " + formatDateString(airedFromStr);
                        }

                        div.innerHTML = `
                            <div class="suggestion-left">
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
                }
            }).catch(err => console.error(err));
    }, 400);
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

    // Requesting a larger slice from Jikan so we can safely filter out far-future years
    let url = 'https://api.jikan.moe/v4/top/anime?limit=25&page=' + currentCatalogPage;
    if (currentCatalogType === 'airing' || currentCatalogType === 'upcoming') { 
        url += '&filter=' + currentCatalogType; 
    } else if (currentCatalogType === 'bypopularity') { 
        url += '&filter=bypopularity'; 
    } else if (currentCatalogType === 'favorite') {
        url += '&filter=favorite';
    }

    fetch(url)
        .then(res => res.json())
        .then(json => {
            if (!isAppend) display.innerHTML = "";
            
            const oldBtn = document.getElementById("loadMoreBtn");
            if (oldBtn) oldBtn.remove();

            let list = json.data || [];
            
            // FILTER: If looking at upcoming seasons, filter out entries scheduled beyond this year
            if (currentCatalogType === 'upcoming') {
                const currentYear = new Date().getFullYear(); // Evaluates cleanly to 2026
                list = list.filter(anime => {
                    const releaseStr = anime.aired && anime.aired.from ? anime.aired.from : "";
                    if (!releaseStr) return true; // Keep TBA entries if near horizon
                    const releaseYear = new Date(releaseStr).getFullYear();
                    return !isNaN(releaseYear) && releaseYear <= currentYear;
                });
            }

            // Cap rendering to a standard layout grid size
            const visibleList = list.slice(0, 12);

            if (visibleList.length === 0) {
                display.innerHTML = '<div class="empty-text">No immediate upcoming releases found for this cycle.</div>';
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

                let catalogMetaBadge = (totalEp > 0 ? totalEp + ' Ep' : 'Airing');
                if (currentCatalogType === 'upcoming') {
                    catalogMetaBadge = "🗓️ " + formatDateString(airedFromStr);
                }

                card.innerHTML = `
                    <img src="${imageUrl}">
                    <div class="catalog-info">
                        <div class="catalog-title">${anime.title}</div>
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
                    <img src="${imageUrl}">
                    <div class="catalog-info">
                        <div class="catalog-title">${anime.title}</div>
                        <div class="catalog-meta" style="color: #3effa2;">Time: ${broadTime || 'N/A'} JST</div>
                        <div class="airing-schedule-badge" data-day="${broadDay}" data-time="${broadTime}" data-premiered="${airedFromStr}" style="margin:0; font-size:10px;">⏳ ${trackingCd}</div>
                        <div style="margin-top: 5px; width: 100%;">
                            ${menuHtml}
                        </div>
                    </div>`;
                display.appendChild(card);
            });
            startLiveUiTicking();
        })
        .catch(err => { display.innerHTML = '<div class="empty-text">Jikan API busy. Wait a moment and click tab again!</div>'; });
}

function addAnimeWithStatus(event, title, totalEp, imageUrl, isAiring, broadDay, broadTime, airedFromStr, targetStatus) {
    if (event) {
        event.stopPropagation();
        document.querySelectorAll('.dropdown-menu-content').forEach(el => el.style.display = 'none');
    }

    if (db.some(a => a.title.toLowerCase() === title.toLowerCase())) { 
        alert("Already tracking this show!"); 
        return; 
    }
    
    db.push({ 
        id: Date.now(), 
        title: title, 
        status: targetStatus, 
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
    
    document.getElementById("addTitle").value = "";
    document.getElementById("suggestionsPanel").style.display = "none";
    
    renderDashboard();
    alert(`Added ${title} directly to your "${targetStatus}" list!`);
}

function updateEpisode(id, change) {
    db = db.map(a => {
        if (a.id === id) {
            let n = a.currentEp + change;
            if (n < 0) n = 0;
            if (a.totalEp > 0 && n > a.totalEp) n = a.totalEp;
            a.currentEp = n;
            if (a.totalEp > 0 && a.currentEp === a.totalEp) a.status = "Completed";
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
    
    if (anime.totalEp > 0 && newEp > anime.totalEp) {
        newEp = anime.totalEp;
    }
    
    db = db.map(a => {
        if (a.id === id) {
            a.currentEp = newEp;
            if (a.totalEp > 0 && a.currentEp === a.totalEp) {
                a.status = "Completed";
            }
        }
        return a;
    });
    
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
    renderDashboard();
}

function rotateStatus(id) {
    const states = ["Watching", "Plan to Watch", "Paused", "Dropped", "Completed"];
    db = db.map(a => { if (a.id === id) { a.status = states[(states.indexOf(a.status) + 1) % 5]; } return a; });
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
}

function saveCardNotes(id, val) {
    db = db.map(a => { if (a.id === id) { a.notes = val; } return a; });
    localStorage.setItem("otakuJikanPremiumDB", JSON.stringify(db));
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
    container.innerHTML = "";
    
    let processedList = db.filter(a => filterState === "all" || a.status === filterState);
    
    if (sortState === "title") {
        processedList.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortState === "rating") {
        processedList.sort((a, b) => (b.score || 0) - (a.score || 0));
    } else if (sortState === "progress") {
        processedList.sort((a, b) => b.currentEp - a.currentEp);
    }
    
    if (processedList.length === 0) { container.innerHTML = '<div class="empty-text">No anime tracked here.</div>'; return; }

    processedList.forEach(a => {
        const card = document.createElement("div");
        card.className = "anime-card";
        card.style.alignItems = "flex-start"; 
        
        const displayTotal = a.totalEp > 0 ? a.totalEp : "?";
        const pct = a.totalEp > 0 ? (a.currentEp / a.totalEp) * 100 : 0;
        const currentScore = a.score || 0;
        const currentNotes = a.notes || "";

        let airingScheduleHTML = "";
        if (a.isAiring && a.broadcastDay && a.broadcastTime) {
            const initialCountdown = getCountdownString(a.broadcastDay, a.broadcastTime, a.premieredDate || "");
            airingScheduleHTML = `<div class="airing-schedule-badge" data-day="${a.broadcastDay}" data-time="${a.broadcastTime}" data-premiered="${a.premieredDate || ''}">⏳ ${initialCountdown}</div>`;
        }

        const cssBadgeClass = a.status.toLowerCase().replace(/\s+/g, '-');

        card.innerHTML = `
            <img src="${a.image}" class="card-thumb" style="height: 140px;">
            <div class="card-details" style="height: auto; gap: 8px;">
                <div>
                    <div class="card-header">
                        <div class="anime-title">${a.title}</div>
                        <button class="status-badge ${cssBadgeClass}">${a.status}</button>
                    </div>
                    ${airingScheduleHTML}
                    <div class="episode-module" style="margin-top: 8px;">
                        <div class="counter-row">
                            <span class="ep-label">Ep:</span>
                            <button class="ep-btn ep-minus">-</button>
                            <span class="ep-count" style="cursor: pointer; text-decoration: underline dotted; min-width: 45px; text-align: center;" title="Click to jump to episode">${a.currentEp} / ${displayTotal}</span>
                            <button class="ep-btn ep-plus">+</button>
                        </div>
                        <div class="progress-bar-track"><div class="progress-fill" style="width:${pct}%"></div></div>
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

loadCatalog("airing");