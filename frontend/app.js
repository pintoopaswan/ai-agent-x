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

// Canvas Audio wave animation variables
let canvasCtx = visualizerCanvas.getContext('2d');
let animationFrameId;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    setupTabSwitching();
    initSpeechRecognition();
    initSpeechSynthesis();
    loadConfiguration();
    loadToolsList();
    setupConfigHandlers();
    setupCanvas();

    // Wire up query submitters
    sendTextBtn.addEventListener('click', handleTextQuerySubmit);
    textQueryInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleTextQuerySubmit();
    });

    micBtn.addEventListener('click', toggleListening);
});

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
    // Show/hide relevant fields on provider change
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

    // Toggle key visibility
    document.getElementById('toggle-key-visibility').addEventListener('click', () => {
        const type = openaiKeyInput.type === 'password' ? 'text' : 'password';
        openaiKeyInput.type = type;
        const icon = document.querySelector('#toggle-key-visibility i');
        icon.classList.toggle('fa-eye');
        icon.classList.toggle('fa-eye-slash');
    });

    // Handle Config Save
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

    // Interactive settings check handlers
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
        listeningStatusText.textContent = 'Voice features not supported in this browser.';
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
        listeningStatusText.textContent = "Listening... Speak now";
        listeningStatusText.classList.add('active');
        logToTerminal('system', 'Microphone active.');
        startVisualizerAnimation();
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
        stopVisualizerAnimation();

        // If continuous, restart after a brief pause unless already triggered or speaking
        if (continuousListening && !window.speechSynthesis.speaking) {
            setTimeout(startListening, 1500);
        } else {
            listeningStatusText.textContent = 'Click the microphone or say "Aura" to start';
        }
    };
}

function initSpeechSynthesis() {
    if (!window.speechSynthesis) {
        logToTerminal('system', 'Text-to-Speech (speechSynthesis) is not supported in this browser.');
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
    } catch (e) {
        // Already started
    }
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

    // Stop recognition during TTS output to avoid self-loop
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
        // Restore continuous listening if it was active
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

        // Log details to execution log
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

        // Update local conversational history
        if (data.history) {
            conversationHistory = data.history;
        }
    } catch (err) {
        logToTerminal('system', `Failed to get response: ${err.message}`);
        appendMessage('assistant', `Sorry, I encountered a connection error. Please verify the backend endpoint and your connection.`);
    }
}

function handleTextQuerySubmit() {
    const txt = textQueryInput.value.trim();
    if (!txt) return;

    appendMessage('user', txt);
    textQueryInput.value = '';
    sendQueryToAgent(txt);
}

// --- CANVAS OSCILLOSCOPE ANIMATION ---

function setupCanvas() {
    const resizeCanvas = () => {
        visualizerCanvas.width = visualizerCanvas.parentElement.clientWidth;
        visualizerCanvas.height = visualizerCanvas.parentElement.clientHeight;
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    drawWave(0);
}

function drawWave(time) {
    const width = visualizerCanvas.width;
    const height = visualizerCanvas.height;

    canvasCtx.clearRect(0, 0, width, height);

    if (!isListening) {
        // Idle thin elegant circle/wave
        canvasCtx.beginPath();
        canvasCtx.arc(width / 2, height / 2, 70, 0, 2 * Math.PI);
        canvasCtx.strokeStyle = 'rgba(0, 242, 254, 0.15)';
        canvasCtx.lineWidth = 1.5;
        canvasCtx.stroke();
        return;
    }

    // Draw 3 layers of harmonic interactive waves rotating/pulsing
    const centerX = width / 2;
    const centerY = height / 2;
    const baseRadius = 75;

    for (let layer = 0; layer < 3; layer++) {
        canvasCtx.beginPath();
        const segments = 120;
        const speedMultiplier = (layer + 1) * 0.003;
        const frequency = 4 + layer * 2;
        const amplitude = 12 - layer * 3;

        for (let i = 0; i <= segments; i++) {
            const angle = (i / segments) * Math.PI * 2;
            const waveOffset = Math.sin(angle * frequency + time * speedMultiplier) * amplitude;
            const r = baseRadius + waveOffset;
            const x = centerX + Math.cos(angle) * r;
            const y = centerY + Math.sin(angle) * r;

            if (i === 0) {
                canvasCtx.moveTo(x, y);
            } else {
                canvasCtx.lineTo(x, y);
            }
        }

        canvasCtx.closePath();

        if (layer === 0) {
            canvasCtx.strokeStyle = 'rgba(0, 242, 254, 0.8)';
            canvasCtx.shadowBlur = 15;
            canvasCtx.shadowColor = 'rgba(0, 242, 254, 0.5)';
        } else if (layer === 1) {
            canvasCtx.strokeStyle = 'rgba(79, 172, 254, 0.5)';
            canvasCtx.shadowBlur = 0;
        } else {
            canvasCtx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            canvasCtx.shadowBlur = 0;
        }

        canvasCtx.lineWidth = 2;
        canvasCtx.stroke();
    }

    // Reset shadow
    canvasCtx.shadowBlur = 0;
}

function startVisualizerAnimation() {
    const animate = (time) => {
        drawWave(time);
        animationFrameId = requestAnimationFrame(animate);
    };
    animate(0);
}

function stopVisualizerAnimation() {
    cancelAnimationFrame(animationFrameId);
    drawWave(0); // redraw idle
}
