"use client";

import React, { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  MessageSquare,
  Plus,
  Send,
  Image as ImageIcon,
  X,
  CreditCard,
  Check,
  AlertCircle,
  Menu,
  Trash2,
  Activity,
  FileText,
  Lock,
  Moon,
  Sun
} from "lucide-react";

// Types
interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  image_base64?: string;
  image_mime_type?: string;
  node?: string; // current active langgraph node
  toolCalls?: Array<{ name: string; args: any; id: string }>;
  timestamp: number;
}

interface Thread {
  id: string;
  title: string;
  messages: Message[];
  status: "completed" | "paused";
  interrupts?: Array<{ id: string; value: any }> | null;
  createdAt: number;
}

const API_BASE_URL = "https://chemist-api-1013482758027.us-central1.run.app";

export default function Home() {
  // States
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [inputText, setInputText] = useState("");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  
  // Image attachment state
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);

  // Active executing node state
  const [currentNode, setCurrentNode] = useState<string | null>(null);

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-close sidebar on mobile on initial load
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  }, []);

  // Helper to close sidebar on mobile
  const closeSidebarOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  };

  // Load threads from LocalStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem("chemist_ai_threads");
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Thread[];
        setThreads(parsed);
        if (parsed.length > 0) {
          setActiveThreadId(parsed[0].id);
        }
      } catch (e) {
        console.error("Failed to parse saved threads", e);
      }
    }
  }, []);

  // Save threads to LocalStorage when they change
  useEffect(() => {
    if (threads.length > 0) {
      localStorage.setItem("chemist_ai_threads", JSON.stringify(threads));
    } else {
      localStorage.removeItem("chemist_ai_threads");
    }
  }, [threads]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [threads, activeThreadId, isStreaming, currentNode]);

  // Find currently active thread
  const activeThread = threads.find((t) => t.id === activeThreadId) || null;

  // Start a new thread
  const handleNewChat = () => {
    const newThreadId = `thread-${Date.now()}`;
    const newThread: Thread = {
      id: newThreadId,
      title: "New Conversation",
      messages: [],
      status: "completed",
      createdAt: Date.now(),
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThreadId);
    setAttachedImage(null);
    setCurrentNode(null);
    closeSidebarOnMobile();
  };

  // Delete a thread
  const handleDeleteChat = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeThreadId === id) {
      const remaining = threads.filter((t) => t.id !== id);
      if (remaining.length > 0) {
        setActiveThreadId(remaining[0].id);
      } else {
        setActiveThreadId(null);
      }
    }
  };

  // Clear all history
  const handleClearAll = () => {
    if (confirm("Are you sure you want to delete all chat history?")) {
      setThreads([]);
      setActiveThreadId(null);
      setAttachedImage(null);
      setCurrentNode(null);
    }
  };

  // File Upload handler
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please upload an image file.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      // Extract the raw base64 data without metadata headers
      const base64Data = result.split(",")[1];
      setAttachedImage({
        base64: base64Data,
        mimeType: file.type,
        previewUrl: result,
      });
    };
    reader.readAsDataURL(file);
    // Reset file input so same file can be selected again
    e.target.value = "";
  };

  // Remove attached image
  const handleRemoveImage = () => {
    setAttachedImage(null);
  };

  // Quick prompt selection handler
  const handleQuickPrompt = (promptText: string, requiresImage: boolean = false) => {
    if (requiresImage) {
      fileInputRef.current?.click();
      // We will set the text input as well
      setInputText(promptText);
    } else {
      setInputText(promptText);
    }
  };

  // Call the API for streaming
  const handleSend = async (resumePayload?: any) => {
    if (!inputText.trim() && !attachedImage && !resumePayload) return;
    if (isStreaming) return;

    // 1. Get or create thread
    let currentThreadId = activeThreadId;
    let currentThread = activeThread;
    if (!currentThreadId) {
      currentThreadId = `thread-${Date.now()}`;
      currentThread = {
        id: currentThreadId,
        title: inputText.trim() ? (inputText.trim().substring(0, 30) + (inputText.trim().length > 30 ? "..." : "")) : "Prescription Order",
        messages: [],
        status: "completed",
        createdAt: Date.now(),
      };
      setThreads((prev) => [currentThread!, ...prev]);
      setActiveThreadId(currentThreadId);
    }

    // 2. Prepare message details
    const userMessageId = `msg-user-${Date.now()}`;
    const userMessage: Message = {
      id: userMessageId,
      role: "user",
      content: resumePayload ? "[Approved payment processing]" : inputText,
      image_base64: attachedImage?.base64,
      image_mime_type: attachedImage?.mimeType,
      timestamp: Date.now(),
    };

    // Update thread locally with User message
    const updatedMessages = [...(currentThread?.messages || []), userMessage];
    
    // Auto rename conversation title if it was default
    let updatedTitle = currentThread?.title || "New Conversation";
    if (updatedTitle === "New Conversation" && inputText.trim()) {
      updatedTitle = inputText.trim().substring(0, 32) + (inputText.trim().length > 32 ? "..." : "");
    }

    setThreads((prev) =>
      prev.map((t) =>
        t.id === currentThreadId
          ? { ...t, title: updatedTitle, messages: updatedMessages, status: "completed", interrupts: null }
          : t
      )
    );

    // Reset inputs
    setInputText("");
    setAttachedImage(null);
    setIsStreaming(true);
    setCurrentNode(null);

    // Create placeholder for assistant response
    const assistantMessageId = `msg-ai-${Date.now()}`;
    let assistantMessageText = "";
    
    // Add placeholder assistant message to chat
    setThreads((prev) =>
      prev.map((t) =>
        t.id === currentThreadId
          ? {
              ...t,
              messages: [
                ...updatedMessages,
                {
                  id: assistantMessageId,
                  role: "assistant",
                  content: "",
                  timestamp: Date.now(),
                },
              ],
            }
          : t
      )
    );

    try {
      // Create request payload
      const body: any = {
        thread_id: currentThreadId,
      };

      if (resumePayload) {
        body.resume = resumePayload;
      } else {
        if (userMessage.content) body.message = userMessage.content;
        if (userMessage.image_base64) {
          body.image_base64 = userMessage.image_base64;
          body.image_mime_type = userMessage.image_mime_type;
        }
      }

      const response = await fetch(`${API_BASE_URL}/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error(`Server returned status ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) throw new Error("Response body is not readable");

      let buffer = "";
      let activeInterruptDetails: any = null;
      let newThreadStatus: "completed" | "paused" = "completed";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        // Save the last incomplete chunk back into buffer
        buffer = lines.pop() || "";

        let currentEventName = "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;

          if (line.startsWith("event:")) {
            currentEventName = line.replace("event:", "").trim();
          } else if (line.startsWith("data:")) {
            const dataStr = line.replace("data:", "").trim();
            try {
              const data = JSON.parse(dataStr);

              switch (currentEventName) {
                case "token":
                  if (data.token) {
                    assistantMessageText += data.token;
                    // Update assistant message content in state
                    setThreads((prev) =>
                      prev.map((t) =>
                        t.id === currentThreadId
                          ? {
                              ...t,
                              messages: t.messages.map((m) =>
                                m.id === assistantMessageId
                                  ? { ...m, content: assistantMessageText }
                                  : m
                              ),
                            }
                          : t
                      )
                    );
                  }
                  break;

                case "node":
                  if (data.node) {
                    setCurrentNode(data.node);
                    // Update node details inside message
                    setThreads((prev) =>
                      prev.map((t) =>
                        t.id === currentThreadId
                          ? {
                              ...t,
                              messages: t.messages.map((m) =>
                                m.id === assistantMessageId
                                  ? { ...m, node: data.node }
                                  : m
                              ),
                            }
                          : t
                      )
                    );
                  }
                  break;

                case "interrupt":
                  newThreadStatus = "paused";
                  activeInterruptDetails = data.interrupts;
                  break;

                case "complete":
                  newThreadStatus = "completed";
                  break;

                case "error":
                  assistantMessageText += `\n\n**[API Error]** ${data.detail || "An unexpected error occurred."}`;
                  setThreads((prev) =>
                    prev.map((t) =>
                      t.id === currentThreadId
                        ? {
                            ...t,
                            messages: t.messages.map((m) =>
                              m.id === assistantMessageId
                                ? { ...m, content: assistantMessageText }
                                : m
                            ),
                          }
                        : t
                    )
                  );
                  break;

                default:
                  break;
              }
            } catch (e) {
              console.error("JSON parsing error inside stream line:", line, e);
            }
          }
        }
      }

      // Update thread final state
      setThreads((prev) =>
        prev.map((t) =>
          t.id === currentThreadId
            ? {
                ...t,
                status: newThreadStatus,
                interrupts: activeInterruptDetails,
              }
            : t
        )
      );

    } catch (error: any) {
      console.error("Streaming error:", error);
      // Append error message to assistant bubble
      setThreads((prev) =>
        prev.map((t) =>
          t.id === currentThreadId
            ? {
                ...t,
                messages: t.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        content:
                          m.content +
                          `\n\n**[Connection Error]** Could not communicate with the pharmacy API. Verify connection and try again.`,
                      }
                    : m
                ),
              }
            : t
        )
      );
    } finally {
      setIsStreaming(false);
      setCurrentNode(null);
    }
  };

  // Payment Confirmation Action
  const handlePaymentDecision = async (approve: boolean) => {
    if (!activeThread || !activeThread.interrupts) return;
    
    // Find the current active interrupt details
    const interrupt = activeThread.interrupts[0];
    if (!interrupt) return;

    let payload: any = null;
    if (approve) {
      payload = {
        decisions: [{ type: "approve" }]
      };
    } else {
      payload = {
        decisions: [{ type: "reject", feedback: "Payment was cancelled/declined by the user." }]
      };
    }

    // Call stream endpoint to resume conversation
    await handleSend(payload);
  };

  // Helper to get user-friendly node descriptions
  const getNodeDescription = (node: string) => {
    switch (node) {
      case "search_inventory":
        return "Checking database for medication inventory...";
      case "calculate_total":
        return "Calculating prices, processing fees, and taxes...";
      case "process_payment":
        return "Initiating transaction authorization gateway...";
      default:
        return `Executing system pipeline: ${node}...`;
    }
  };

  return (
    <div className="flex h-[100dvh] w-screen overflow-hidden bg-[#070b13] text-slate-100 font-sans">
      
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-20 md:hidden transition-opacity"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar Panel */}
      <aside
        className={`${
          isSidebarOpen ? "translate-x-0 w-80 flex-shrink-0" : "-translate-x-full w-80 md:w-0 md:translate-x-0"
        } fixed md:relative top-0 left-0 bottom-0 overflow-hidden glass-panel border-r border-white/5 flex flex-col h-full transition-all duration-300 ease-in-out z-30`}
      >
        {/* Sidebar Header */}
        <div className="p-4 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-teal-600 flex items-center justify-center shadow-lg shadow-teal-500/20">
              <span className="font-bold text-white tracking-wider text-sm">CH</span>
            </div>
            <div>
              <h1 className="font-semibold text-white text-sm tracking-wide leading-none">Chemist AI</h1>
              <span className="text-[10px] text-teal-400 font-medium tracking-wider uppercase">Pharmacy Assistant</span>
            </div>
          </div>
        </div>

        {/* Create New Chat Button */}
        <div className="p-4">
          <button
            onClick={handleNewChat}
            className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-medium text-sm py-2.5 px-4 rounded-xl transition-all duration-200 shadow-lg shadow-teal-600/10 hover:shadow-teal-600/25 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            New Prescription Chat
          </button>
        </div>

        {/* Thread History List */}
        <div className="flex-1 overflow-y-auto px-2 space-y-1">
          {threads.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-center text-slate-500 px-4">
              <MessageSquare className="h-6 w-6 mb-2 opacity-50" />
              <p className="text-xs">No saved prescription orders yet</p>
            </div>
          ) : (
            threads.map((t) => {
              const isActive = t.id === activeThreadId;
              return (
                <div
                  key={t.id}
                  onClick={() => {
                    setActiveThreadId(t.id);
                    setAttachedImage(null);
                    setCurrentNode(null);
                    closeSidebarOnMobile();
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveThreadId(t.id);
                      setAttachedImage(null);
                      setCurrentNode(null);
                      closeSidebarOnMobile();
                    }
                  }}
                  className={`w-full text-left flex items-start justify-between gap-3 p-3 rounded-xl transition-all duration-200 group relative cursor-pointer select-none ${
                    isActive
                      ? "bg-white/5 border border-white/10 text-white"
                      : "text-slate-400 hover:bg-white/[0.02] border border-transparent"
                  }`}
                >
                  <div className="flex gap-2.5 min-w-0">
                    <MessageSquare className={`h-4 w-4 shrink-0 mt-0.5 ${isActive ? "text-teal-400" : "text-slate-500"}`} />
                    <div className="truncate">
                      <p className="font-medium text-xs truncate leading-snug">{t.title}</p>
                      <span className="text-[9px] text-slate-500">
                        {new Date(t.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={(e) => handleDeleteChat(t.id, e)}
                    className="opacity-0 group-hover:opacity-100 hover:bg-white/10 p-1 rounded-md transition-all text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Sidebar Footer */}
        {threads.length > 0 && (
          <div className="p-4 border-t border-white/5">
            <button
              onClick={handleClearAll}
              className="w-full flex items-center justify-center gap-1.5 border border-white/5 hover:border-red-950/50 hover:bg-red-950/20 text-slate-400 hover:text-red-400 text-xs py-2 rounded-lg transition-all duration-150"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Conversation History
            </button>
          </div>
        )}
      </aside>

      {/* Main Chat Frame */}
      <main className="flex-1 flex flex-col h-full bg-[#080d15] relative">
        
        {/* Header Bar */}
        <header className="h-14 border-b border-white/5 bg-slate-950/30 flex items-center justify-between px-4 z-10">
          <div className="flex items-center gap-3 overflow-hidden">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-1.5 rounded-lg hover:bg-white/5 transition-all text-slate-400 hover:text-white shrink-0"
              title="Toggle sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <div className="overflow-hidden">
                <h2 className="text-xs font-semibold text-white truncate">
                  {activeThread ? activeThread.title : "Chemist AI Chat"}
                </h2>
                <p className="text-[9px] text-slate-400 leading-none truncate">
                  Pharmacy Assistant Engine v1.0
                </p>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            <div className="text-[10px] text-slate-500 flex items-center gap-1.5 border border-white/5 bg-white/[0.01] px-2.5 py-1 rounded-full">
              <Lock className="h-2.5 w-2.5 shrink-0" />
              <span className="hidden sm:inline">Local Storage Secured</span>
              <span className="sm:hidden">Secured</span>
            </div>
          </div>
        </header>

        {/* Conversation Message Space */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
          {!activeThread || activeThread.messages.length === 0 ? (
            // Landing Dashboard
            <div className="max-w-2xl mx-auto py-8 md:py-16 flex flex-col items-center">
              <div className="h-16 w-16 rounded-2xl bg-teal-950/50 border border-teal-500/20 flex items-center justify-center mb-6 shadow-xl shadow-teal-500/5">
                <Activity className="h-8 w-8 text-teal-400" />
              </div>
              <h2 className="text-xl md:text-2xl font-bold bg-gradient-to-r from-teal-400 via-emerald-400 to-cyan-400 bg-clip-text text-transparent mb-3 text-center">
                Welcome to Chemist AI
              </h2>
              <p className="text-sm text-slate-400 text-center max-w-md mb-8">
                Intake medication requests, search instant database stock inventory levels, compute bills automatically, and perform checkouts safely.
              </p>

              {/* Strict Medical Guardrail Notice */}
              <div className="w-full bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 flex gap-3 mb-8">
                <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-200/80 leading-relaxed">
                  <span className="font-semibold text-amber-400 block mb-0.5">STRICT MEDICAL GUARDRAIL:</span>
                  I am not a doctor. I cannot offer medical diagnosis, suggestions, or prescription drug recommendations. Direct queries of medical concern to a licensed physician.
                </div>
              </div>

              {/* Sample Quickprompts */}
              <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  onClick={() => handleQuickPrompt("Check inventory for Amoxicillin 500mg")}
                  className="p-4 rounded-xl border border-white/5 bg-white/[0.01] hover:bg-white/[0.03] hover:border-teal-500/30 text-left transition-all duration-200 group"
                >
                  <p className="text-xs font-semibold text-teal-400 mb-1 group-hover:text-teal-300">Inventory Lookup</p>
                  <p className="text-[11px] text-slate-400 leading-normal">Check if Amoxicillin 500mg is in stock and what the unit price is.</p>
                </button>
                <button
                  onClick={() => handleQuickPrompt("I want to buy 10 units of Ibuprofen 200mg and calculate the total bill")}
                  className="p-4 rounded-xl border border-white/5 bg-white/[0.01] hover:bg-white/[0.03] hover:border-teal-500/30 text-left transition-all duration-200 group"
                >
                  <p className="text-xs font-semibold text-teal-400 mb-1 group-hover:text-teal-300">Price Calculations</p>
                  <p className="text-[11px] text-slate-400 leading-normal">Calculate total, processing fees, and sales taxes for medication units.</p>
                </button>
                <button
                  onClick={() => handleQuickPrompt("Please extract the prescription medications from my photo.", true)}
                  className="p-4 rounded-xl border border-white/5 bg-white/[0.01] hover:bg-white/[0.03] hover:border-teal-500/30 text-left transition-all duration-200 group"
                >
                  <p className="text-xs font-semibold text-teal-400 mb-1 group-hover:text-teal-300">Attach Prescription</p>
                  <p className="text-[11px] text-slate-400 leading-normal">Upload a physical prescription slip photo to extract name and quantity.</p>
                </button>
              </div>
            </div>
          ) : (
            // Message Bubbles List
            <div className="max-w-3xl mx-auto space-y-6">
              {activeThread.messages.map((message) => {
                const isUser = message.role === "user";
                return (
                  <div
                    key={message.id}
                    className={`flex gap-4 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {/* Assistant Profile Icon */}
                    {!isUser && (
                      <div className="h-8 w-8 rounded-lg bg-teal-950 border border-teal-500/30 flex items-center justify-center shrink-0 mt-1 shadow-md shadow-teal-500/5">
                        <Activity className="h-4 w-4 text-teal-400" />
                      </div>
                    )}

                    <div className="max-w-[85%] flex flex-col gap-1">
                      {/* Message Bubble Container */}
                      <div
                        className={`rounded-2xl p-4 shadow-sm ${
                          isUser
                            ? "bg-teal-600 text-white rounded-tr-none"
                            : "bg-slate-900/60 border border-white/5 rounded-tl-none text-slate-200"
                        }`}
                      >
                        {/* User Uploaded Image Preview */}
                        {isUser && message.image_base64 && (
                          <div className="mb-3 rounded-lg overflow-hidden border border-white/10 max-h-48 max-w-sm">
                            <img
                              src={`data:${message.image_mime_type || "image/jpeg"};base64,${message.image_base64}`}
                              alt="Uploaded Prescription Attachment"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}

                        {/* Text Render area */}
                        {message.content ? (
                          <div className="prose-markdown">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {message.content}
                            </ReactMarkdown>
                          </div>
                        ) : (
                          // Streaming/Thinking Loader placeholder
                          <div className="flex items-center gap-2 text-slate-400 text-xs py-1">
                            <span className="pulse-loader">
                              <span className="pulse-dot"></span>
                              <span className="pulse-dot"></span>
                              <span className="pulse-dot"></span>
                            </span>
                            Thinking...
                          </div>
                        )}
                      </div>

                      {/* Display Running Tool execution metadata */}
                      {!isUser && message.node && message.id.includes("msg-ai") && (
                        <span className="text-[10px] text-teal-400 font-medium px-2 py-0.5 bg-teal-500/5 rounded-md flex items-center gap-1.5 w-fit border border-teal-500/10">
                          <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-ping" />
                          {getNodeDescription(message.node)}
                        </span>
                      )}
                    </div>

                    {/* User Profile Icon */}
                    {isUser && (
                      <div className="h-8 w-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 mt-1">
                        <span className="text-xs font-bold text-slate-300">ME</span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Running Status indicator for overall streams */}
              {isStreaming && currentNode && (
                <div className="flex gap-4 items-center pl-12">
                  <span className="text-[11px] text-slate-400 flex items-center gap-2 bg-white/[0.02] border border-white/5 py-1.5 px-3 rounded-xl animate-pulse">
                    <Activity className="h-3 w-3 text-teal-400 animate-spin" />
                    {getNodeDescription(currentNode)}
                  </span>
                </div>
              )}

              {/* Interactive payment card overlay for active interrupts */}
              {activeThread.status === "paused" && activeThread.interrupts && (
                <div className="pl-12 max-w-xl">
                  <div className="glass-card border border-amber-500/30 rounded-2xl p-5 shadow-xl relative overflow-hidden bg-gradient-to-br from-slate-900 to-slate-950">
                    {/* Accent strip */}
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 to-orange-500" />
                    
                    <div className="flex items-start gap-3.5">
                      <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
                        <CreditCard className="h-5 w-5" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-semibold text-white mb-0.5">
                          Payment Authorization Required
                        </h3>
                        <p className="text-xs text-slate-400 mb-4 leading-normal">
                          The Pharmacy Assistant is ready to process your transaction. Please authorize payment below to secure prescription checkout.
                        </p>

                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => handlePaymentDecision(true)}
                            disabled={isStreaming}
                            className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium text-xs py-2 px-3 rounded-xl transition-all duration-200 shadow-md shadow-emerald-600/10 hover:shadow-emerald-600/25 active:scale-[0.98]"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve Transaction
                          </button>
                          <button
                            onClick={() => handlePaymentDecision(false)}
                            disabled={isStreaming}
                            className="flex-1 flex items-center justify-center gap-1.5 bg-red-950/40 hover:bg-red-900/40 text-red-300 disabled:opacity-50 font-medium text-xs py-2 px-3 rounded-xl border border-red-900/30 transition-all duration-200"
                          >
                            <X className="h-3.5 w-3.5" />
                            Decline & Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar Section */}
        <div className="p-4 border-t border-white/5 bg-slate-950/15">
          <div className="max-w-3xl mx-auto flex flex-col gap-3">
            
            {/* Thumbnail preview of attachments */}
            {attachedImage && (
              <div className="flex items-center gap-2 bg-white/[0.02] border border-white/5 py-1.5 px-2.5 rounded-xl w-fit">
                <div className="h-8 w-8 rounded-lg overflow-hidden border border-white/10 shrink-0">
                  <img src={attachedImage.previewUrl} alt="Thumbnail preview" className="w-full h-full object-cover" />
                </div>
                <div className="max-w-xs overflow-hidden">
                  <p className="text-[10px] font-semibold text-slate-300 truncate">Prescription Attached</p>
                  <p className="text-[8px] text-slate-500">Mime: {attachedImage.mimeType}</p>
                </div>
                <button
                  onClick={handleRemoveImage}
                  className="p-1 rounded-md hover:bg-white/10 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Input Action Controls */}
            <div className="relative flex items-center">
              {/* Hidden file input */}
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/*"
                className="hidden"
                disabled={isStreaming || (activeThread?.status === "paused")}
              />

              {/* Image attachment Button */}
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isStreaming || (activeThread?.status === "paused")}
                className="absolute left-3 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-all disabled:opacity-30 disabled:hover:bg-transparent"
                title="Attach photo of prescription"
              >
                <ImageIcon className="h-4.5 w-4.5" />
              </button>

              {/* Text Input area */}
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleSend();
                  }
                }}
                disabled={isStreaming || (activeThread?.status === "paused")}
                placeholder={
                  activeThread?.status === "paused"
                    ? "Payment approval required. Respond using transaction authorization panel above."
                    : "Type message or ask about prescriptions..."
                }
                className="w-full bg-[#0d121c] border border-white/5 text-slate-200 rounded-2xl py-3 pl-12 pr-12 text-sm placeholder-slate-500 focus:outline-none focus:border-teal-500/50 focus:ring-1 focus:ring-teal-500/50 disabled:opacity-50"
              />

              {/* Submit message Button */}
              <button
                onClick={() => handleSend()}
                disabled={isStreaming || (!inputText.trim() && !attachedImage) || (activeThread?.status === "paused")}
                className="absolute right-3 bg-teal-600 hover:bg-teal-500 text-white p-2 rounded-xl disabled:opacity-30 disabled:hover:bg-teal-600 transition-all shadow-md active:scale-95"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Disclaimer disclaimer */}
            <div className="text-[10px] text-slate-500 text-center flex items-center justify-center gap-1">
              <span>© 2026 Chemist AI. Strict Medical Guardrails Active.</span>
            </div>
          </div>
        </div>

      </main>
    </div>
  );
}
