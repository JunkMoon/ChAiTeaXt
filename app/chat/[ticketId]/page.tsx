"use client";

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';

// Create socket instance directly since we don't have socket.ts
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

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = params.ticketId as string;
  
  const [messages, setMessages] = useState<Array<any>>([]);
  const [input, setInput] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Connect to Socket.io server
  useEffect(() => {
    // Connect the socket
    connectSocket();
    
    // Get user session
    const session = JSON.parse(localStorage.getItem('chatSession') || '{}');
    
    // Join chat room
    socket.emit('join-chat', {
      ticketId: ticketId || session.ticketId,
      userId: session.userId
    });

    // Listen for connection
    socket.on('connect', () => {
      setIsConnected(true);
      console.log('Connected to chat server');
    });

    // Listen for chat history
    socket.on('chat-history', (history: any) => {
      setMessages(history);
    });

    // Listen for new messages
    socket.on('new-message', (message: any) => {
      setMessages((prev) => [...prev, message]);
    });

    // Listen for disconnect
    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    // Cleanup on unmount
    return () => {
      socket.off('connect');
      socket.off('chat-history');
      socket.off('new-message');
      socket.off('disconnect');
      disconnectSocket();
    };
  }, [ticketId]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !isConnected) return;

    const session = JSON.parse(localStorage.getItem('chatSession') || '{}');
    
    socket.emit('send-message', {
      ticketId: ticketId || session.ticketId,
      userId: session.userId,
      role: 'user',
      message: input
    });

    setInput('');
  };

  const endChat = () => {
    disconnectSocket();
    localStorage.removeItem('chatSession');
    router.push('/');
  };

  return (
    <div className="flex flex-col min-h-screen w-full bg-[url('/PurpleOmbreBG.png')] bg-cover bg-center bg-no-repeat"> 
    
    {/* Navigation Header */}
    <nav className="z-50 absolute top-5 left-5 right-5 flex items-center justify-between bg-black/70 px-10 py-4 rounded-full text-zinc-200 shadow-xl">
  
      {/* Nav Links */}
      <div className="flex items-center gap-20">
        <Link href="/" className="hover:text-[#ae97e7] font-bold text-2xl">ChAi TeaXt</Link> 

        <div className="flex gap-10 text-2xl">
          <Link href="/about" className="hover:text-[#ae97e7]">About</Link>
          <Link href="/developers" className="hover:text-[#ae97e7]">Developers</Link>
          <Link href="/help" className="hover:text-[#ae97e7]">Help</Link>
        </div>
      </div>
  
      <div className="flex items-center gap-4">
        <div className={`flex items-center ${isConnected ? 'text-green-400' : 'text-red-400'}`}>
          <div className={`w-3 h-3 rounded-full mr-2 ${isConnected ? 'bg-green-500' : 'bg-red-500'}`}></div>
          {isConnected ? 'Connected' : 'Disconnected'}
        </div>
        <button 
          onClick={endChat}
          className="text-2xl hover:text-[#ae97e7]"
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
          <p className="text-zinc-300">Chat ID: {ticketId}</p>
          <p className="text-zinc-400 text-sm">Messages: {messages.length}</p>
        </div>
        
        {/* Messages Container */}
        <div className="h-96 overflow-y-auto mb-6 p-4 bg-black/30 rounded-xl border border-zinc-700">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-zinc-400">
              <div className="text-6xl mb-4">💬</div>
              <p className="text-xl">Start chatting with your AI assistant!</p>
              <p className="text-zinc-500 mt-2">Type your message below</p>
            </div>
          ) : (
            messages.map((msg, index) => (
              <div
                key={msg.id || index}
                className={`mb-4 ${msg.role === 'user' ? 'text-right' : ''}`}
              >
                <div className={`inline-block max-w-xs md:max-w-md lg:max-w-lg rounded-2xl px-6 py-3 ${
                  msg.role === 'user'
                    ? 'bg-[#5e17eb] text-white rounded-tr-none'
                    : 'bg-zinc-800 text-zinc-100 rounded-tl-none'
                }`}>
                  <p className="text-sm mb-1 opacity-75">
                    {msg.role === 'user' ? 'You' : 'AI Assistant'}
                  </p>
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
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your message here..."
            className="flex-grow p-4 bg-zinc-900 border border-zinc-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-[#ae97e7]"
            disabled={!isConnected}
          />
          <button
            type="submit"
            disabled={!input.trim() || !isConnected}
            className={`px-8 py-4 font-semibold rounded-xl transition ${
              input.trim() && isConnected
                ? 'bg-[#5e17eb] hover:bg-[#ae97e7] text-white'
                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
            }`}
          >
            Send
          </button>
        </form>
        
        {/* Connection Status */}
        {!isConnected && (
          <div className="mt-4 p-3 bg-amber-900/30 border border-amber-700 text-amber-200 rounded-lg text-center">
            ⚠️ Reconnecting to chat server...
          </div>
        )}
        
        {/* Info */}
        <div className="mt-6 text-center text-zinc-400 text-sm">
          💡 Your chat is automatically saved. Refresh the page to continue where you left off.
        </div>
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