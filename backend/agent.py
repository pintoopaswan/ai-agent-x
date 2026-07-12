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
1. "thought": Your reasoning about what to do next.
2. "tool_calls": A list of tool calls, or null if no tool is needed. Each tool call must be an object with:
   - "name": The name of the tool to run.
   - "arguments": A dictionary of arguments for that tool.
3. "response": A conversational, friendly, spoken-style summary/response to the user (e.g., "I've added that task to your list" or "Sure, searching the web for you now...").

IMPORTANT RULES:
- If a tool is needed, list it in "tool_calls". After the tool is executed, you will be called again with the tool output so you can formulate a final answer.
- Keep your conversational "response" concise, warm, and natural since it will be spoken back to the user via Text-to-Speech.
- Always output valid JSON only. Do not wrap it in markdown code blocks like ```json ... ```.

Examples:
- User: "Add buy groceries to my todo list"
  Output: {{"thought": "The user wants to add 'buy groceries' to their todo list. I should call the add_todo_item tool.", "tool_calls": [{{"name": "add_todo_item", "arguments": {{"title": "buy groceries"}}}}], "response": "Alright, I'll add 'buy groceries' to your to-do list."}}

- User: "What is the date today?"
  Output: {{"thought": "The user is asking for the current date. I should call get_current_datetime.", "tool_calls": [{{"name": "get_current_datetime", "arguments": {{}}}}], "response": "Checking the date and time for you."}}

- User: "Hi there!"
  Output: {{"thought": "Just a friendly greeting.", "tool_calls": null, "response": "Hello! I'm Aura. How can I help you today?"}}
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
    """Interacts with local Ollama instance."""
    try:
        url = f"{OLLAMA_BASE_URL}/api/chat"
        payload = {
            "model": OLLAMA_MODEL,
            "messages": messages,
            "stream": False,
            "options": {
                "temperature": 0.4
            },
            "format": "json"
        }
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(url, json=payload)
            if resp.status_code == 200:
                content = resp.json().get("message", {}).get("content", "{}")
                return parse_json_response(content)
            else:
                return {
                    "thought": f"Ollama error: HTTP {resp.status_code}",
                    "tool_calls": None,
                    "response": "Ollama is not responding. Please make sure the service is running locally."
                }
    except Exception as e:
        logger.error(f"Ollama error: {e}")
        return {
            "thought": "Ollama connection failed.",
            "tool_calls": None,
            "response": "I couldn't reach my local model. Please ensure Ollama is installed and running."
        }

def parse_json_response(content: str) -> Dict[str, Any]:
    """Helper to safely parse the JSON returned by LLM models."""
    content = content.strip()
    # Handle markdown block wraps just in case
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

    # Store decision in current history for final answer turn if tools are used
    current_turn_history.append({"role": "assistant", "content": json.dumps(decision)})

    if not tool_calls:
        # No tool needed, return immediate response
        return decision, current_turn_history

    # Execute tools
    tool_outputs = []
    for call in tool_calls:
        name = call.get("name")
        args = call.get("arguments", {})

        if name in TOOLS_MAP:
            try:
                # Handle empty args
                if not args:
                    res = TOOLS_MAP[name]()
                else:
                    res = TOOLS_MAP[name](**args)
                tool_outputs.append(f"Tool '{name}' output: {res}")
            except Exception as e:
                tool_outputs.append(f"Tool '{name}' failed: {e}")
        else:
            tool_outputs.append(f"Tool '{name}' is not registered or unavailable.")

    # Combine tool results and pass back to LLM for final synthesis
    tool_result_content = "\n".join(tool_outputs)
    current_turn_history.append({"role": "user", "content": f"System Tool Execution Results:\n{tool_result_content}"})

    # Final turn
    final_decision = run_agent_turn(current_turn_history)
    current_turn_history.append({"role": "assistant", "content": json.dumps(final_decision)})

    return final_decision, current_turn_history
