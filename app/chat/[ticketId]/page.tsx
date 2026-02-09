"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:8081';
const socket = require('socket.io-client')(SOCKET_URL, {
  autoConnect: false,
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
});

const connectSocket = () => {
  socket.connect();
};

const disconnectSocket = () => {
  socket.disconnect();
};

type TicketDetails = {
  description: string;
  device_info: string;
  category: string;
};

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = params.ticketId as string;
  
  const [messages, setMessages] = useState<Array<any>>([]);
  const [input, setInput] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isGuest, setIsGuest] = useState(true);
  const [conversationStep, setConversationStep] = useState<'description' | 'device_info' | 'category' | 'complete'>('description');
  const [ticketDetails, setTicketDetails] = useState<TicketDetails>({
    description: '',
    device_info: '',
    category: ''
  });
  const [initialFlowComplete, setInitialFlowComplete] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const user = localStorage.getItem("user");
    setIsGuest(!user);
  }, []);

  // Connect to Socket.io server
  useEffect(() => {
    connectSocket();
    
    const session = JSON.parse(localStorage.getItem('chatSession') || '{}');
    
    socket.emit('join-chat', {
      ticketId: ticketId || session.ticketId,
      userId: session.userId
    });

    socket.on('connect', () => {
      setIsConnected(true);
      console.log('Connected to chat server');
      
      // Send initial AI message when first connected and no messages
      if (messages.length === 0) {
        setTimeout(() => {
          const initialAIMessage = {
            id: Date.now(),
            role: 'assistant',
            message: 'Hello, what is the problem you are facing today?',
            timestamp: new Date().toISOString(),
          };
          setMessages([initialAIMessage]);
          
          // Emit to server that initial message was sent
          socket.emit('initial-message', {
            ticketId: ticketId || session.ticketId,
            message: initialAIMessage
          });
        }, 500);
      }
    });

    socket.on('chat-history', (history: any) => {
      if (history.length > 0) {
        // Check if initial flow is already completed
        const hasCategory = history.some((msg: any) => 
          msg.metadata && JSON.parse(msg.metadata).type === 'category'
        );
        
        if (hasCategory) {
          setInitialFlowComplete(true);
          setConversationStep('complete');
          
          // Extract ticket details from metadata
          const descriptionMsg = history.find((msg: any) => 
            msg.metadata && JSON.parse(msg.metadata).type === 'description'
          );
          const deviceMsg = history.find((msg: any) => 
            msg.metadata && JSON.parse(msg.metadata).type === 'device_info'
          );
          const categoryMsg = history.find((msg: any) => 
            msg.metadata && JSON.parse(msg.metadata).type === 'category'
          );
          
          if (descriptionMsg) setTicketDetails(prev => ({ ...prev, description: descriptionMsg.message }));
          if (deviceMsg) setTicketDetails(prev => ({ ...prev, device_info: deviceMsg.message }));
          if (categoryMsg) setTicketDetails(prev => ({ ...prev, category: categoryMsg.message }));
        }
        setMessages(history);
      }
    });

    socket.on('new-message', (message: any) => {
      setMessages(prev => [...prev, message]);
      setIsSending(false);
      
      // Focus input after receiving message
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    return () => {
      socket.off('connect');
      socket.off('chat-history');
      socket.off('new-message');
      socket.off('disconnect');
      disconnectSocket();
    };
  }, [ticketId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleInitialFlow = useCallback((userInput: string, session: any) => {
    switch (conversationStep) {
      case 'description':
        // Store description
        const description = userInput;
        setTicketDetails(prev => ({ ...prev, description }));
        
        // Emit description to database
        socket.emit('ticket-details', {
          ticketId: ticketId || session.ticketId,
          userId: session.userId,
          type: 'description',
          value: description,
          timestamp: new Date().toISOString()
        });
        
        // Send next question
        setTimeout(() => {
          const aiMessage = {
            id: Date.now(),
            role: 'assistant',
            message: 'Before we move forward, what device or system are you having issues with? (If unsure, say "Unsure")',
            timestamp: new Date().toISOString(),
          };
          setMessages(prev => [...prev, aiMessage]);
          setConversationStep('device_info');
          
          // Emit AI message to server
          socket.emit('assistant-message', {
            ticketId: ticketId || session.ticketId,
            message: aiMessage
          });
        }, 500);
        break;
        
      case 'device_info':
        // Store device info
        const device_info = userInput;
        setTicketDetails(prev => ({ ...prev, device_info }));
        
        // Emit device info to database
        socket.emit('ticket-details', {
          ticketId: ticketId || session.ticketId,
          userId: session.userId,
          type: 'device_info',
          value: device_info,
          timestamp: new Date().toISOString()
        });
        
        // Send next question
        setTimeout(() => {
          const aiMessage = {
            id: Date.now(),
            role: 'assistant',
            message: 'Do you know if this is a hardware or software issue?',
            timestamp: new Date().toISOString(),
          };
          setMessages(prev => [...prev, aiMessage]);
          setConversationStep('category');
          
          // Emit AI message to server
          socket.emit('assistant-message', {
            ticketId: ticketId || session.ticketId,
            message: aiMessage
          });
        }, 500);
        break;
        
      case 'category':
        // Store category
        const category = userInput;
        setTicketDetails(prev => ({ ...prev, category }));
        
        // Emit category to database
        socket.emit('ticket-details', {
          ticketId: ticketId || session.ticketId,
          userId: session.userId,
          type: 'category',
          value: category,
          timestamp: new Date().toISOString()
        });
        
        // Send completion message
        setTimeout(() => {
          const aiMessage = {
            id: Date.now(),
            role: 'assistant',
            message: 'Thank you for providing this information. Now I can help you better. Please describe your issue in more detail.',
            timestamp: new Date().toISOString(),
          };
          setMessages(prev => [...prev, aiMessage]);
          setConversationStep('complete');
          setInitialFlowComplete(true);
          
          // Emit AI message to server
          socket.emit('assistant-message', {
            ticketId: ticketId || session.ticketId,
            message: aiMessage
          });
        }, 500);
        break;
    }
  }, [conversationStep, ticketId]);

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !isConnected || isSending) return;

    setIsSending(true);
    const session = JSON.parse(localStorage.getItem('chatSession') || '{}');
    
    // Create user message
    const userMessage = {
      id: Date.now(),
      role: 'user',
      message: input,
      timestamp: new Date().toISOString(),
    };
    
    // Add user message to local state
    setMessages(prev => [...prev, userMessage]);
    
    // Emit user message to server
    socket.emit('send-message', {
      ticketId: ticketId || session.ticketId,
      userId: session.userId,
      role: 'user',
      message: input,
      metadata: conversationStep !== 'complete' ? { 
        type: conversationStep,
        value: input 
      } : null
    });

    // Handle initial conversation flow
    if (conversationStep !== 'complete') {
      handleInitialFlow(input, session);
    }

    setInput('');
    
    // Set a timeout to re-enable sending if no response comes back
    setTimeout(() => {
      setIsSending(false);
    }, 3000);
  };

  const endChat = () => {
    disconnectSocket();
    localStorage.removeItem('chatSession');
    
    if (isGuest) {
      router.push('/');
    } else {
      router.push('/dashboard');
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(e);
    }
  };

  return (
    <div className="flex flex-col min-h-screen w-full bg-[url('/PurpleOmbreBG.png')] bg-cover bg-center bg-no-repeat"> 
    
    {/* Navigation Header */}
    <nav className="z-50 absolute top-5 left-5 right-5 flex items-center justify-between bg-black/70 px-10 py-4 rounded-full text-zinc-200 shadow-xl">
  
      <div className="flex items-center gap-20">
        <Link href={isGuest ? "/" : "/dashboard"} className="hover:text-[#ae97e7] font-bold text-2xl">
          ChAi TeaXt
        </Link> 

        <div className="flex gap-10 text-2xl">
          <Link href="/about" className="hover:text-[#ae97e7]">About</Link>
          <Link href="/developers" className="hover:text-[#ae97e7]">Developers</Link>
          <Link href="/help" className="hover:text-[#ae97e7]">Help</Link>
        </div>
      </div>
  
      <div className="flex items-center gap-6">
        <div className={`flex items-center ${isConnected ? 'text-green-400' : 'text-red-400'}`}>
          <div className={`w-3 h-3 rounded-full mr-2 ${isConnected ? 'bg-green-500' : 'bg-red-500'}`}></div>
          {isConnected ? 'Connected' : 'Disconnected'}
        </div>
        
        <div className="text-zinc-300 text-lg">
          {isGuest ? ' Guest User' : ' Logged In'}
        </div>
        
        <button 
          onClick={endChat}
          className="text-xl bg-red-600 hover:bg-red-700 px-6 py-2 rounded-full transition-colors"
        >
          End Chat
        </button>
      </div>
    </nav> 

    {/* Chat Container */}
    <div className="flex-1 flex flex-col items-center justify-center p-8 mt-20">
      <div className="w-full max-w-4xl bg-black/70 rounded-2xl shadow-2xl p-6">
        
        {/* Chat Header */}
        <div className="text-center mb-6">
          <h1 className="text-4xl font-bold text-white mb-2">AI Support Chat</h1>
          <p className="text-zinc-300">Ticket ID: {ticketId}</p>
          <p className="text-zinc-400 text-sm">Messages: {messages.length}</p>
          
          {/* Initial Flow Progress */}
          {!initialFlowComplete && (
            <div className="mt-4">
              <div className="flex justify-between text-sm text-zinc-400 mb-1">
                <span>Problem Description</span>
                <span>Device Info</span>
                <span>Category</span>
              </div>
              <div className="w-full bg-zinc-800 rounded-full h-2">
                <div 
                  className="bg-[#ae97e7] h-2 rounded-full transition-all duration-300"
                  style={{
                    width: conversationStep === 'description' ? '33%' : 
                           conversationStep === 'device_info' ? '66%' : 
                           conversationStep === 'category' ? '100%' : '100%'
                  }}
                ></div>
              </div>
              <p className="text-xs text-[#ae97e7] mt-1">
                {conversationStep === 'description' && 'Step 1: Describe your problem'}
                {conversationStep === 'device_info' && 'Step 2: Specify device/system'}
                {conversationStep === 'category' && 'Step 3: Identify issue type'}
              </p>
            </div>
          )}
          
          {isGuest && (
            <div className="mt-2 bg-yellow-900/30 border border-yellow-700 text-yellow-200 rounded-lg p-2 text-sm">
              ⓘ Guest chat - Sign up to save your chat history
            </div>
          )}
        </div>
        
        {/* Messages Container */}
        <div className="h-96 overflow-y-auto mb-6 p-4 bg-black/30 rounded-xl border border-zinc-700">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-zinc-400">
              <div className="text-6xl mb-4"></div>
              <p className="text-xl">Connecting to AI assistant...</p>
              <p className="text-zinc-500 mt-2">Please wait a moment</p>
            </div>
          ) : (
            messages.map((msg, index) => (
              <div
                key={msg.message_id || msg.id || index}
                className={`mb-4 ${msg.role === 'user' ? 'text-right' : ''}`}
              >
                <div className={`inline-block max-w-xs md:max-w-md lg:max-w-lg rounded-2xl px-6 py-3 ${
                  msg.role === 'user'
                    ? 'bg-[#5e17eb] text-white rounded-tr-none'
                    : 'bg-zinc-800 text-zinc-100 rounded-tl-none'
                }`}>
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-sm opacity-75">
                      {msg.role === 'user' ? 'You' : 'AI Assistant'}
                    </p>
                    {msg.metadata && typeof msg.metadata === 'string' && JSON.parse(msg.metadata).type && (
                      <span className="text-xs bg-black/50 px-2 py-1 rounded">
                        {JSON.parse(msg.metadata).type}
                      </span>
                    )}
                  </div>
                  <p className="text-lg">{msg.message}</p>
                  <p className="text-xs mt-2 opacity-60">
                    {new Date(msg.timestamp || msg.created_at).toLocaleTimeString([], { 
                      hour: '2-digit', 
                      minute: '2-digit' 
                    })}
                  </p>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
        
        {/* Input Form */}
        <form onSubmit={sendMessage} className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder={
              conversationStep === 'description' ? "Describe the problem you're facing..." :
              conversationStep === 'device_info' ? "What device or system (e.g., 'Windows laptop', 'iPhone', 'Unsure')..." :
              conversationStep === 'category' ? "Is this a hardware or software issue?..." :
              "Type your message here..."
            }
            className="flex-grow p-4 bg-zinc-900 border border-zinc-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-[#ae97e7]"
            disabled={!isConnected || isSending}
            autoFocus
          />
          <button
            type="submit"
            disabled={!input.trim() || !isConnected || isSending}
            className={`px-8 py-4 font-semibold rounded-xl transition ${
              input.trim() && isConnected && !isSending
                ? 'bg-[#5e17eb] hover:bg-[#ae97e7] text-white'
                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
            }`}
          >
            {isSending ? 'Sending...' : 'Send'}
          </button>
        </form>
        
        {/* Connection Status */}
        {!isConnected && (
          <div className="mt-4 p-3 bg-amber-900/30 border border-amber-700 text-amber-200 rounded-lg text-center">
             Reconnecting to chat server...
          </div>
        )}
        
        {/* Info */}
        <div className="mt-6 text-center text-zinc-400 text-sm">
          {!initialFlowComplete 
            ? "Please complete the initial questions so I can help you better."
            : isGuest 
              ? "You're chatting as a guest. Sign up to save your chat history permanently."
              : "Your chat is being saved to your account."}
        </div>
        
        {/* Ticket Details Summary */}
        {initialFlowComplete && (
          <div className="mt-4 p-4 bg-zinc-900/50 rounded-lg border border-zinc-700">
            <h3 className="text-lg text-white mb-2">Issue Summary:</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-zinc-400">Problem:</p>
                <p className="text-white truncate">{ticketDetails.description}</p>
              </div>
              <div>
                <p className="text-zinc-400">Device:</p>
                <p className="text-white">{ticketDetails.device_info}</p>
              </div>
              <div>
                <p className="text-zinc-400">Category:</p>
                <p className="text-white">{ticketDetails.category}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>

    {/* Footer */}
    <footer className="w-full py-8 px-6 bg-black/70 text-zinc-200">
      <div className=" mx-auto flex flex-col justify-between items-center gap-6">
        <div className="flex gap-10 text-xl">
          <Link href="/about" className="hover:text-[#ae97e7]">About</Link>
          <Link href="/developers" className="hover:text-[#ae97e7]">Developers</Link>
          <Link href="/help" className="hover:text-[#ae97e7]">Help</Link>
        </div>
      </div>

      {/* Copyright */}
      <div className="mt-8 text-center text-zinc-400 text-sm">
        &copy; {new Date().getFullYear()} ChAi TeaXt AI Help Desk System. All rights reserved.
      </div>
    </footer>
    </div>
  );
}