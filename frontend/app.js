// Global State Variables
let recognition;
let isListening = false;
let autoSpeak = true;
let continuousListening = false;
let voices = [];
let selectedVoice = null;
let currentTtsUtterance = null;
let conversationHistory = [];

// DOM Elements
const micBtn = document.getElementById('mic-btn');
const listeningStatusText = document.getElementById('listening-status-text');
const providerSelect = document.getElementById('provider-select');
const modelInput = document.getElementById('model-input');
const ollamaUrlInput = document.getElementById('ollama-url');
const ollamaUrlGroup = document.getElementById('ollama-url-group');
const openaiKeyInput = document.getElementById('openai-key');
const openaiKeyGroup = document.getElementById('openai-key-group');
const continuousCheck = document.getElementById('continuous-listening');
const autoSpeakCheck = document.getElementById('auto-speak');
const ttsVoiceSelect = document.getElementById('tts-voice');
const skillsList = document.getElementById('skills-list');
const configForm = document.getElementById('config-form');
const chatMessages = document.getElementById('chat-messages');
const textQueryInput = document.getElementById('text-query');
const sendTextBtn = document.getElementById('send-text-btn');
const executionLog = document.getElementById('execution-log-output');
const visualizerCanvas = document.getElementById('visualizer-canvas');
const tabButtons = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// Dynamic Sidebar Controls
const settingsToggleBtn = document.getElementById('settings-toggle-btn');
const settingsCloseBtn = document.getElementById('settings-close-btn');
const settingsSidebar = document.getElementById('settings-sidebar');

// Floating Dashboard Elements
const dashboardTime = document.getElementById('dashboard-time');
const dashboardDate = document.getElementById('dashboard-date');
const dashboardTemp = document.getElementById('dashboard-temp');
const dashboardLocation = document.getElementById('dashboard-location');

// Canvas Visualizer Engine (3D Sphere Particle System)
let canvasCtx = visualizerCanvas.getContext('2d');
let animationFrameId;
let particles = [];
const PARTICLE_COUNT = 150;
let angleX = 0.002;
let angleY = 0.005;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    setupTabSwitching();
    initSpeechRecognition();
    initSpeechSynthesis();
    loadConfiguration();
    loadToolsList();
    setupConfigHandlers();
    setupCanvas();
    setupSidebarToggle();
    startClock();
    loadMockDashboardMetrics();

    // Wire up query submitters
    sendTextBtn.addEventListener('click', handleTextQuerySubmit);
    textQueryInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleTextQuerySubmit();
    });

    micBtn.addEventListener('click', toggleListening);
});

// --- TIME & METRICS MOCK SENSORS ---

function startClock() {
    const updateTime = () => {
        const now = new Date();
        // Time
        dashboardTime.textContent = now.toTimeString().split(' ')[0];
        // Date
        const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
        dashboardDate.textContent = now.toLocaleDateString('en-US', options);
    };
    updateTime();
    setInterval(updateTime, 1000);
}

function loadMockDashboardMetrics() {
    // Dynamic mock temperatures and standard fallback coordinate configurations
    const locations = [
        "San Francisco, CA", "New York, NY", "London, UK", "Paris, FR", "Tokyo, JP", "Berlin, DE"
    ];
    const temps = ["18°C", "22°C", "24°C", "15°C", "26°C", "21°C"];

    // Randomize initial realistic readings on page load
    const idx = Math.floor(Math.random() * locations.length);
    dashboardTemp.textContent = temps[idx];
    dashboardLocation.textContent = locations[idx];
}

// --- SIDEBAR DRAWER TOGGLERS ---

function setupSidebarToggle() {
    settingsToggleBtn.addEventListener('click', () => {
        settingsSidebar.classList.add('open');
    });

    settingsCloseBtn.addEventListener('click', () => {
        settingsSidebar.classList.remove('open');
    });

    // Close on escape press
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            settingsSidebar.classList.remove('open');
        }
    });
}

// --- UI AND CONFIG SETUP ---

function setupTabSwitching() {
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            tabButtons.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            btn.classList.add('active');
            document.getElementById(`${tabId}-tab`).classList.add('active');
        });
    });
}

function setupConfigHandlers() {
    providerSelect.addEventListener('change', () => {
        const val = providerSelect.value;
        if (val === 'openai') {
            ollamaUrlGroup.style.display = 'none';
            openaiKeyGroup.style.display = 'flex';
            modelInput.placeholder = 'e.g. gpt-4o-mini';
        } else {
            ollamaUrlGroup.style.display = 'flex';
            openaiKeyGroup.style.display = 'none';
            modelInput.placeholder = 'e.g. llama3';
        }
    });

    document.getElementById('toggle-key-visibility').addEventListener('click', () => {
        const type = openaiKeyInput.type === 'password' ? 'text' : 'password';
        openaiKeyInput.type = type;
        const icon = document.querySelector('#toggle-key-visibility i');
        icon.classList.toggle('fa-eye');
        icon.classList.toggle('fa-eye-slash');
    });

    configForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const configData = {
            provider: providerSelect.value,
            model: modelInput.value || (providerSelect.value === 'openai' ? 'gpt-4o-mini' : 'llama3'),
            openai_key: openaiKeyInput.value || null,
            ollama_url: ollamaUrlInput.value || null
        };

        logToTerminal('system', `Updating system configuration...`);
        try {
            const res = await fetch('/api/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(configData)
            });
            const data = await res.json();
            if (data.status === 'success') {
                logToTerminal('system', 'Configuration saved successfully.');
                appendMessage('assistant', 'System settings updated successfully.');
            }
        } catch (err) {
            logToTerminal('system', `Error saving config: ${err.message}`);
        }
    });

    continuousCheck.addEventListener('change', () => {
        continuousListening = continuousCheck.checked;
        logToTerminal('system', `Hands-free Mode is now ${continuousListening ? 'ON' : 'OFF'}`);
        if (continuousListening && !isListening) {
            startListening();
        }
    });

    autoSpeakCheck.addEventListener('change', () => {
        autoSpeak = autoSpeakCheck.checked;
        if (!autoSpeak && window.speechSynthesis.speaking) {
            window.speechSynthesis.cancel();
        }
    });
}

async function loadConfiguration() {
    try {
        const res = await fetch('/api/config');
        const data = await res.json();

        providerSelect.value = data.provider;
        providerSelect.dispatchEvent(new Event('change'));

        if (data.provider === 'openai') {
            modelInput.value = data.openai_model;
        } else {
            modelInput.value = data.ollama_model;
            ollamaUrlInput.value = data.ollama_url;
        }

        continuousListening = continuousCheck.checked;
        autoSpeak = autoSpeakCheck.checked;
    } catch (err) {
        logToTerminal('system', `Failed to load active backend config: ${err.message}`);
    }
}

async function loadToolsList() {
    try {
        const res = await fetch('/api/tools');
        const data = await res.json();
        skillsList.innerHTML = '';

        data.tools.forEach(tool => {
            const li = document.createElement('li');
            li.innerHTML = `<i class="fa-solid fa-circle-check"></i> <strong>${tool.name}</strong>`;
            li.title = tool.description;
            skillsList.appendChild(li);
        });
    } catch (err) {
        logToTerminal('system', `Failed to load skills list: ${err.message}`);
    }
}

// --- CONSOLE LOGGER & CHAT BUILDER ---

function logToTerminal(type, message) {
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;

    let prefix = '[system]: ';
    if (type === 'tool') prefix = '[tool-execution]: ';
    if (type === 'thought') prefix = '[thought]: ';
    if (type === 'response') prefix = '[response]: ';

    entry.textContent = `${prefix}${message}`;
    executionLog.appendChild(entry);
    executionLog.scrollTop = executionLog.scrollHeight;
}

function appendMessage(sender, text) {
    const msg = document.createElement('div');
    msg.className = `chat-message ${sender === 'user' ? 'user-message' : 'assistant-message'}`;

    const avatar = sender === 'user' ? '<i class="fa-solid fa-user"></i>' : '<i class="fa-solid fa-robot"></i>';

    msg.innerHTML = `
        <div class="msg-avatar">${avatar}</div>
        <div class="msg-bubble">${text}</div>
    `;
    chatMessages.appendChild(msg);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// --- VOICE (SPEECH RECOGNITION AND SYNTHESIS) ---

function initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        logToTerminal('system', 'Web Speech API (SpeechRecognition) is not supported in this browser.');
        listeningStatusText.textContent = 'Voice features not supported.';
        micBtn.disabled = true;
        return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
        isListening = true;
        micBtn.classList.add('listening');
        listeningStatusText.textContent = "Listening...";
        listeningStatusText.classList.add('active');
        logToTerminal('system', 'Microphone active.');
    };

    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        logToTerminal('system', `Speech Recognized: "${transcript}"`);
        appendMessage('user', transcript);
        sendQueryToAgent(transcript);
    };

    recognition.onerror = (event) => {
        logToTerminal('system', `Speech recognition error: ${event.error}`);
        stopListening();
    };

    recognition.onend = () => {
        isListening = false;
        micBtn.classList.remove('listening');
        listeningStatusText.classList.remove('active');

        if (continuousListening && !window.speechSynthesis.speaking) {
            setTimeout(startListening, 1500);
        } else {
            listeningStatusText.textContent = 'Click to speak or say "Aura"';
        }
    };
}

function initSpeechSynthesis() {
    if (!window.speechSynthesis) {
        logToTerminal('system', 'Text-to-Speech is not supported in this browser.');
        return;
    }

    const populateVoices = () => {
        voices = window.speechSynthesis.getVoices();
        ttsVoiceSelect.innerHTML = '';

        voices.forEach((v, idx) => {
            const option = document.createElement('option');
            option.value = idx;
            option.textContent = `${v.name} (${v.lang})`;
            if (v.name.includes("Google") || v.name.includes("Natural")) {
                option.selected = true;
                selectedVoice = v;
            }
            ttsVoiceSelect.appendChild(option);
        });

        if (!selectedVoice && voices.length > 0) {
            selectedVoice = voices[0];
        }
    };

    populateVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = populateVoices;
    }

    ttsVoiceSelect.addEventListener('change', () => {
        selectedVoice = voices[ttsVoiceSelect.value];
    });
}

function startListening() {
    if (!recognition) return;
    try {
        if (window.speechSynthesis.speaking) {
            window.speechSynthesis.cancel();
        }
        recognition.start();
    } catch (e) {}
}

function stopListening() {
    if (!recognition) return;
    try {
        recognition.stop();
    } catch (e) {}
}

function toggleListening() {
    if (isListening) {
        stopListening();
    } else {
        startListening();
    }
}

function speakText(text) {
    if (!autoSpeak || !window.speechSynthesis) return;

    const wasContinuous = continuousListening;
    if (wasContinuous) {
        continuousListening = false;
        stopListening();
    }

    if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
    }

    currentTtsUtterance = new SpeechSynthesisUtterance(text);
    if (selectedVoice) {
        currentTtsUtterance.voice = selectedVoice;
    }

    currentTtsUtterance.onend = () => {
        if (wasContinuous) {
            continuousListening = true;
            setTimeout(startListening, 1000);
        }
    };

    window.speechSynthesis.speak(currentTtsUtterance);
}

// --- BACKEND API SUBMISSION ---

async function sendQueryToAgent(queryText) {
    logToTerminal('system', `Sending command to Aura backend...`);

    try {
        const res = await fetch('/api/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: queryText,
                history: conversationHistory
            })
        });

        if (!res.ok) {
            throw new Error(`HTTP Error ${res.status}`);
        }

        const data = await res.json();

        if (data.thought) {
            logToTerminal('thought', data.thought);
        }
        if (data.tool_calls && data.tool_calls.length > 0) {
            data.tool_calls.forEach(call => {
                logToTerminal('tool', `Invoking tool: ${call.name} with args ${JSON.stringify(call.arguments)}`);
            });
        }
        if (data.response) {
            logToTerminal('response', data.response);
            appendMessage('assistant', data.response);
            speakText(data.response);
        }

        if (data.history) {
            conversationHistory = data.history;
        }
    } catch (err) {
        logToTerminal('system', `Failed to get response: ${err.message}`);
        appendMessage('assistant', `Connection error occurred.`);
    }
}

function handleTextQuerySubmit() {
    const txt = textQueryInput.value.trim();
    if (!txt) return;

    appendMessage('user', txt);
    textQueryInput.value = '';
    sendQueryToAgent(txt);
}

// --- ADVANCED 3D PARTICLE SPHERE ENGINE ---

class Particle3D {
    constructor() {
        this.reset();
    }

    reset() {
        // Place particles on a sphere shell coordinates
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos((Math.random() * 2) - 1);
        const radius = 170 + Math.random() * 15; // Base radius size

        this.x = radius * Math.sin(phi) * Math.cos(theta);
        this.y = radius * Math.sin(phi) * Math.sin(theta);
        this.z = radius * Math.cos(phi);

        this.colorVal = Math.random();
    }

    rotateX(angle) {
        const rad = angle;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const y1 = this.y * cos - this.z * sin;
        const z1 = this.y * sin + this.z * cos;
        this.y = y1;
        this.z = z1;
    }

    rotateY(angle) {
        const rad = angle;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const x1 = this.x * cos - this.z * sin;
        const z1 = this.x * sin + this.z * cos;
        this.x = x1;
        this.z = z1;
    }

    draw(ctx, width, height, isSpeechActive) {
        // Simple perspective projection
        const focalLength = 350;
        const scale = focalLength / (focalLength + this.z);

        const projX = (this.x * scale) + width / 2;
        const projY = (this.y * scale) + height / 2;

        // Depth-based size and transparency values
        const size = Math.max(0.5, (2.5 * scale) + (isSpeechActive ? 1.5 : 0));
        const alpha = Math.min(1.0, Math.max(0.1, (focalLength - this.z) / (focalLength * 1.5)));

        ctx.beginPath();
        ctx.arc(projX, projY, size, 0, Math.PI * 2);

        if (isSpeechActive) {
            // Hot interactive glowing color scheme
            ctx.fillStyle = `rgba(0, 242, 254, ${alpha})`;
        } else {
            // Idle elegant space matrix colors
            ctx.fillStyle = `rgba(79, 172, 254, ${alpha * 0.7})`;
        }

        ctx.fill();
    }
}

function setupCanvas() {
    const resizeCanvas = () => {
        visualizerCanvas.width = window.innerWidth;
        visualizerCanvas.height = window.innerHeight;
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Seed particles
    particles = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        particles.push(new Particle3D());
    }

    startVisualizer();
}

function startVisualizer() {
    const animate = () => {
        canvasCtx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);

        // Adjust rotational speed based on microphone state
        const currAngleX = isListening ? angleX * 5 : angleX;
        const currAngleY = isListening ? angleY * 5 : angleY;

        // Draw connections / connections density when speaking
        particles.forEach(p => {
            p.rotateX(currAngleX);
            p.rotateY(currAngleY);
            p.draw(canvasCtx, visualizerCanvas.width, visualizerCanvas.height, isListening);
        });

        animationFrameId = requestAnimationFrame(animate);
    };
    animate();
}
