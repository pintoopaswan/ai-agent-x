import json
import logging
import httpx
from typing import Dict, Any, List, Tuple
from openai import OpenAI
from backend.config import (
    LLM_PROVIDER,
    OLLAMA_BASE_URL,
    OLLAMA_MODEL,
    OPENAI_API_KEY,
    OPENAI_MODEL,
)
from backend.tools import TOOLS_MAP, TOOLS_METADATA

logger = logging.getLogger("voice_agent.agent")

SYSTEM_PROMPT = """You are Aura, a helpful and efficient local Voice AI Assistant.
Your purpose is to assist the user with their day-to-day tasks.

You have access to a variety of tools:
{tools_doc}

When a user speaks or submits a command, you should decide if you need to call a tool.
You MUST respond using JSON format. Your response should contain the following fields:
1. "thought": Keep this extremely concise (less than 5 words) to avoid delay.
2. "tool_calls": A list of tool calls, or null if no tool is needed. Each tool call must be an object with:
   - "name": The name of the tool to run.
   - "arguments": A dictionary of arguments for that tool.
3. "response": A conversational, friendly, spoken-style summary/response to the user.

IMPORTANT RULES:
- If a tool is needed, list it in "tool_calls". After the tool is executed, you will be called again with the tool output so you can formulate a final answer.
- Keep your conversational "response" concise, warm, and natural since it will be spoken back to the user via Text-to-Speech.
- Always output valid JSON only. Do not wrap it in markdown code blocks.

Examples:
- User: "Add buy groceries to my todo list"
  Output: {{"thought": "Add groceries.", "tool_calls": [{{"name": "add_todo_item", "arguments": {{"title": "buy groceries"}}}}], "response": "Alright, I'll add 'buy groceries' to your to-do list."}}

- User: "What is the date today?"
  Output: {{"thought": "Check date.", "tool_calls": [{{"name": "get_current_datetime", "arguments": {{}}}}], "response": "Checking the date and time for you."}}

- User: "Hi there!"
  Output: {{"thought": "Greeting user.", "tool_calls": null, "response": "Hello! I'm Aura. How can I help you today?"}}
"""

def generate_tools_documentation() -> str:
    """Generates text representation of available tools for the model prompt."""
    lines = []
    for tool in TOOLS_METADATA:
        lines.append(f"- Name: {tool['name']}")
        lines.append(f"  Description: {tool['description']}")
        lines.append(f"  Parameters: {json.dumps(tool['parameters'])}")
        lines.append("")
    return "\n".join(lines)

def run_agent_turn(messages: List[Dict[str, str]]) -> Dict[str, Any]:
    """Runs a single conversation turn with the selected LLM provider."""
    tools_doc = generate_tools_documentation()
    sys_prompt = SYSTEM_PROMPT.format(tools_doc=tools_doc)

    # Prepare message list for API call
    api_messages = [{"role": "system", "content": sys_prompt}] + messages

    if LLM_PROVIDER == "openai" and OPENAI_API_KEY:
        return run_openai_turn(api_messages)
    else:
        return run_ollama_turn(api_messages)

def run_openai_turn(messages: List[Dict[str, str]]) -> Dict[str, Any]:
    """Interacts with OpenAI API."""
    try:
        client = OpenAI(api_key=OPENAI_API_KEY)
        response = client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=messages,
            response_format={"type": "json_object"},
            temperature=0.4
        )
        content = response.choices[0].message.content
        return parse_json_response(content)
    except Exception as e:
        logger.error(f"OpenAI error: {e}")
        return {
            "thought": f"Failed to call OpenAI: {e}",
            "tool_calls": None,
            "response": "I'm sorry, I'm having trouble connecting to my brain right now."
        }

def run_ollama_turn(messages: List[Dict[str, str]]) -> Dict[str, Any]:
    """Interacts with local Ollama instance with fallback routing (try config url, localhost, and 127.0.0.1 loop)."""
    urls_to_try = [OLLAMA_BASE_URL]

    # Generate fallbacks dynamically
    if "127.0.0.1" in OLLAMA_BASE_URL:
        urls_to_try.append(OLLAMA_BASE_URL.replace("127.0.0.1", "localhost"))
    elif "localhost" in OLLAMA_BASE_URL:
        urls_to_try.append(OLLAMA_BASE_URL.replace("localhost", "127.0.0.1"))
    else:
        urls_to_try.extend(["http://127.0.0.1:11434", "http://localhost:11434"])

    # Deduplicate but preserve order
    seen = set()
    dedup_urls = [x for x in urls_to_try if not (x in seen or seen.add(x))]

    last_error = None
    for try_url in dedup_urls:
        try:
            url = f"{try_url}/api/chat"
            payload = {
                "model": OLLAMA_MODEL,
                "messages": messages,
                "stream": False,
                "options": {
                    "temperature": 0.3,
                    "num_predict": 150 # Drastically limit predictions to optimize latency
                },
                "format": "json"
            }
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(url, json=payload)
                if resp.status_code == 200:
                    content = resp.json().get("message", {}).get("content", "{}")
                    return parse_json_response(content)
                else:
                    last_error = f"HTTP {resp.status_code}"
        except Exception as e:
            last_error = str(e)

    # All routing attempts failed
    logger.error(f"Ollama connection failed: {last_error}")
    return {
        "thought": "Ollama connection failed.",
        "tool_calls": None,
        "response": "I couldn't reach my local model. Please ensure Ollama is installed, running (e.g. run 'ollama serve' in your terminal), and you have downloaded the model (e.g. run 'ollama pull llama3')."
    }

def parse_json_response(content: str) -> Dict[str, Any]:
    """Helper to safely parse the JSON returned by LLM models."""
    content = content.strip()
    if content.startswith("```"):
        lines = content.split("\n")
        if lines[0].startswith("```json"):
            content = "\n".join(lines[1:-1])
        elif lines[0].startswith("```"):
            content = "\n".join(lines[1:-1])

    try:
        return json.loads(content)
    except Exception as e:
        logger.error(f"JSON Parsing failed for: {content}. Error: {e}")
        return {
            "thought": f"Failed to parse model output: {e}",
            "tool_calls": None,
            "response": "I had some trouble understanding that. Could you repeat it?"
        }

def execute_agent_loop(user_query: str, history: List[Dict[str, str]] = None) -> Tuple[Dict[str, Any], List[Dict[str, str]]]:
    """
    Executes the full agent reasoning loop:
    1. User speaks or types a query.
    2. Model determines if any tools are needed.
    3. Runs tools sequentially and appends their outputs.
    4. Model synthesizes final response.
    """
    if history is None:
        history = []

    current_turn_history = history.copy()
    current_turn_history.append({"role": "user", "content": user_query})

    # First turn: Ask model what to do
    decision = run_agent_turn(current_turn_history)
    tool_calls = decision.get("tool_calls")

    current_turn_history.append({"role": "assistant", "content": json.dumps(decision)})

    if not tool_calls:
        return decision, current_turn_history

    # Execute tools
    tool_outputs = []
    for call in tool_calls:
        name = call.get("name")
        args = call.get("arguments", {})

        if name in TOOLS_MAP:
            try:
                if not args:
                    res = TOOLS_MAP[name]()
                else:
                    res = TOOLS_MAP[name](**args)
                tool_outputs.append(f"Tool '{name}' output: {res}")
            except Exception as e:
                tool_outputs.append(f"Tool '{name}' failed: {e}")
        else:
            tool_outputs.append(f"Tool '{name}' is not registered or unavailable.")

    tool_result_content = "\n".join(tool_outputs)
    current_turn_history.append({"role": "user", "content": f"System Tool Execution Results:\n{tool_result_content}"})

    # Final turn
    final_decision = run_agent_turn(current_turn_history)
    current_turn_history.append({"role": "assistant", "content": json.dumps(final_decision)})

    return final_decision, current_turn_history
