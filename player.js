// Music player: Back, Play/Pause and Next.
// Plays the 5 songs in the "songs" folder (song1.mp3 ... song5.mp3).

const audio = document.getElementById('audio');
const titleEl = document.getElementById('songTitle');
const playBtn = document.getElementById('playBtn');
const playIcon = document.getElementById('playIcon');
const pauseIcon = document.getElementById('pauseIcon');

const TITLES = [
	'Lat Lag Gayee (Race 2)',
	'Monsoon Drive (Raga Bhupali)',
	'Desert Highway (Raga Kafi)',
	'Night Lights (Raga Bhairavi)',
	'Hill Top (Raga Khamaj)',
];
let playlist = TITLES.map((title, i) => ({ src: `songs/song${i + 1}.mp3`, title }));
let current = 0;
let failed = 0;            // how many songs in a row could not be loaded
let wantPlay = false;      // should the song play as soon as it loads

function load(i, autoplay, quiet) {
	current = (i + playlist.length) % playlist.length;
	audio.src = playlist[current].src;
	if (!quiet) titleEl.textContent = `${current + 1}. ${playlist[current].title}`;
	wantPlay = autoplay;
	if (autoplay) audio.play().catch(() => {});
}

// playing: Pause icon. stopped: Stop icon (tap it to play)
function showPlaying(on) {
	playIcon.toggleAttribute('hidden', on);      // stop icon
	pauseIcon.toggleAttribute('hidden', !on);
	playBtn.setAttribute('aria-label', on ? 'Pause' : 'Stopped - tap to play');
}

function togglePlay() {
	if (audio.paused) audio.play().catch(() => {}); else audio.pause();
}

playBtn.addEventListener('click', togglePlay);
document.getElementById('nextBtn').addEventListener('click', () => load(current + 1, true));
// like most players: Back restarts the song first, and goes to the previous song if near the start
document.getElementById('prevBtn').addEventListener('click', () => {
	if (audio.currentTime > 3) audio.currentTime = 0; else load(current - 1, true);
});

audio.addEventListener('play', () => { failed = 0; showPlaying(true); });
audio.addEventListener('loadedmetadata', () => { titleEl.textContent = `${current + 1}. ${playlist[current].title}`; });
audio.addEventListener('pause', () => showPlaying(false));
audio.addEventListener('ended', () => load(current + 1, true));
audio.addEventListener('error', () => {
	// missing file: skip to the next one, and stop if none of them exist
	if (++failed >= playlist.length) {
		showPlaying(false);
		titleEl.textContent = 'Songs not found in the songs folder';
		return;
	}
	load(current + 1, wantPlay, true);
});

// keyboard: Space = play/pause, ← = previous, → = next
document.addEventListener('keydown', e => {
	if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
	if (e.code === 'ArrowRight') load(current + 1, true);
	if (e.code === 'ArrowLeft') document.getElementById('prevBtn').click();
});

load(0, false);
