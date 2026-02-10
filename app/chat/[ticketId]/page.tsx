"use client";
import { useState, useEffect, useRef } from 'react';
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

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = params.ticketId as string;
  
  const [messages, setMessages] = useState<Array<any>>([]);
  const [input, setInput] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isGuest, setIsGuest] = useState(true);
  const [conversationStep, setConversationStep] = useState(0); // 0=description, 1=device, 2=category, 3=complete
  const [ticketDetails, setTicketDetails] = useState({
    description: '',
    deviceInfo: '',
    category: '',
    status: 'inprogress'
  });
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const user = localStorage.getItem("user");
    setIsGuest(!user);
  }, []);

  useEffect(() => {
    const setupSocket = () => {
      socket.on('connect', () => {
        setIsConnected(true);
        const session = JSON.parse(localStorage.getItem('chatSession') || '{}');
        socket.emit('joinChat', {
          ticketId: ticketId || session.ticketId,
          userId: session.userId || 'guest'
        });
      });

      socket.on('chatHistory', (history: any) => {
        const formatted = history.map((msg: any) => ({
          id: msg.id || Date.now(),
          role: msg.role,
          message: msg.chatMessages || msg.message,
          timestamp: msg.createdAt || new Date().toISOString()
        }));
        setMessages(formatted);
        
        // Count AI messages to determine step
        const aiCount = formatted.filter((m: any) => m.role === 'assistant').length;
        if (aiCount >= 3) setConversationStep(3);
        else if (aiCount === 2) setConversationStep(2);
        else if (aiCount === 1) setConversationStep(1);
        else setConversationStep(0);
      });

      socket.on('newMessage', (message: any) => {
        setMessages(prev => {
          const exists = prev.some(m => 
            m.id === message.id || 
            (m.message === message.message && m.role === message.role)
          );
          if (exists) return prev;
          
          const newMsg = {
            id: message.id || Date.now(),
            role: message.role,
            message: message.message,
            timestamp: message.timestamp || new Date().toISOString()
          };
          
          // Update step based on AI message
          if (message.role === 'assistant') {
            if (message.message.includes('device or system')) {
              setConversationStep(1);
            } else if (message.message.includes('hardware or software')) {
              setConversationStep(2);
            } else if (message.message.includes('Thank you')) {
              setConversationStep(3);
            }
          }
          
          return [...prev, newMsg];
        });
        
        setIsSending(false);
        
        setTimeout(() => {
          inputRef.current?.focus();
        }, 100);
      });

      socket.on('ticketUpdated', (data: any) => {
        setTicketDetails({
          description: data.description || '',
          deviceInfo: data.deviceInfo || '',
          category: data.category || '',
          status: data.status || 'inprogress'
        });
      });

      socket.on('disconnect', () => {
        setIsConnected(false);
      });
    };

    setupSocket();
    socket.connect();

    return () => {
      socket.off('connect');
      socket.off('chatHistory');
      socket.off('newMessage');
      socket.off('ticketUpdated');
      socket.off('disconnect');
      socket.disconnect();
    };
  }, [ticketId]);

  useEffect(() => {
    const loadTicketData = async () => {
      try {
        const response = await fetch(`http://localhost:8081/api/tickets/${ticketId}`);
        if (response.ok) {
          const data = await response.json();
          if (data.success && data.ticket) {
            setTicketDetails({
              description: data.ticket.description || '',
              deviceInfo: data.ticket.deviceInfo || '',
              category: data.ticket.category || '',
              status: data.ticket.status || 'inprogress'
            });
            
            if (data.ticket.category) setConversationStep(3);
            else if (data.ticket.deviceInfo) setConversationStep(2);
            else if (data.ticket.description) setConversationStep(1);
            else setConversationStep(0);
          }
        }
      } catch (err) {
        console.error('Error loading ticket:', err);
      }
    };
    
    if (ticketId && isConnected) {
      loadTicketData();
    }
  }, [ticketId, isConnected]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !isConnected || isSending) return;

    setIsSending(true);
    const session = JSON.parse(localStorage.getItem('chatSession') || '{}');
    
    const userMessage = {
      id: Date.now(),
      role: 'user',
      message: input,
      timestamp: new Date().toISOString(),
    };
    
    setMessages(prev => [...prev, userMessage]);
    
    socket.emit('sendMessage', {
      ticketId: ticketId || session.ticketId,
      userId: session.userId || 'guest',
      message: input
    });

    setInput('');
    
    setTimeout(() => {
      setIsSending(false);
    }, 3000);
  };

  const endChat = () => {
    socket.disconnect();
    localStorage.removeItem('chatSession');
    router.push(isGuest ? "/" : "/dashboard");
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(e);
    }
  };

  const stepNames = ['description', 'deviceInfo', 'category', 'complete'];

  return (
    <div className="flex flex-col min-h-screen w-full bg-[url('/PurpleOmbreBG.png')] bg-cover bg-center bg-no-repeat"> 
    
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
        <div className="text-zinc-300 text-lg">
          {isGuest ? 'Guest User' : 'Logged In'}
        </div>
        <button 
          onClick={endChat}
          className="text-xl bg-red-600 hover:bg-red-700 px-6 py-2 rounded-full transition-colors"
        >
          End Chat
        </button>
      </div>
    </nav> 

    <div className="flex-1 flex flex-col items-center justify-center p-8 mt-20">
      <div className="w-full max-w-4xl bg-black/70 rounded-2xl shadow-2xl p-6">
        <div className="text-center mb-6">
          <h1 className="text-4xl font-bold text-white mb-2">AI Support Chat</h1>
          <p className="text-zinc-300">Ticket ID: {ticketId}</p>
          

          
          {isGuest && (
            <div className="mt-2 bg-yellow-900/30 border border-yellow-700 text-yellow-200 rounded-lg p-2 text-sm">
              Sign up or Log In to save your chat history
            </div>
          )}
        </div>
        
        <div className="h-96 overflow-y-auto mb-6 p-4 bg-black/30 rounded-xl border border-zinc-700">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-zinc-400">
              <p className="text-xl">Connecting to AI assistant...</p>
              <p className="text-zinc-500 mt-2">Please wait a moment</p>
            </div>
          ) : (
            messages.map((msg, index) => {
              let displayTime = "Just now";
              try {
                const date = new Date(msg.timestamp);
                if (!isNaN(date.getTime())) {
                  displayTime = date.toLocaleTimeString([], { 
                    hour: '2-digit', 
                    minute: '2-digit' 
                  });
                }
              } catch (err) {
                console.error('Error parsing timestamp:', err);
              }
              
              return (
                <div
                  key={msg.id || index}
                  className={`mb-4 ${msg.role === 'user' ? 'text-right' : ''}`}
                >
                  <div className={`inline-block max-w-xs md:max-w-md lg:max-w-lg rounded-2xl px-6 py-3 ${
                    msg.role === 'user'
                      ? 'bg-[#5e17eb] text-white rounded-tr-none'
                      : 'bg-zinc-800 text-zinc-100 rounded-tl-none'
                  }`}>
                    <div className="mb-1">
                      <p className="text-sm opacity-75">
                        {msg.role === 'user' ? 'You' : 'AI Assistant'}
                      </p>
                    </div>
                    <p className="text-lg">{msg.message}</p>
                    <p className="text-xs mt-2 opacity-60">
                      {displayTime}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
        
        <form onSubmit={sendMessage} className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder={
              conversationStep === 0 ? "Describe the problem you're facing..." :
              conversationStep === 1 ? "What device or system are you having issues with? (e.g., 'Windows laptop', 'iPhone', 'Unsure')" :
              conversationStep === 2 ? "Is this a hardware or software issue? (e.g., 'hardware', 'software', 'unsure')" :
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
        
        {!isConnected && (
          <div className="mt-4 p-3 bg-amber-900/30 border border-amber-700 text-amber-200 rounded-lg text-center">
            Reconnecting to chat server...
          </div>
        )}
        
        <div className="mt-6 text-center text-zinc-400 text-sm">
          {conversationStep < 3
            ? "Please complete the initial questions so I can help you better."
            : isGuest 
              ? "You're chatting as a guest. Sign up to save your chat history permanently."
              : "Your chat is being saved to your account."}
        </div>
        
        {conversationStep === 3 && (
          <div className="mt-4 p-4 bg-zinc-900/50 rounded-lg border border-zinc-700">
            <h3 className="text-lg text-white mb-2">Issue Summary:</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-zinc-400">Problem:</p>
                <p className="text-white truncate">{ticketDetails.description || 'Not specified'}</p>
              </div>
              <div>
                <p className="text-zinc-400">Device:</p>
                <p className="text-white">{ticketDetails.deviceInfo || 'Not specified'}</p>
              </div>
              <div>
                <p className="text-zinc-400">Category:</p>
                <p className="text-white">{ticketDetails.category || 'Not specified'}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>

    <footer className="w-full py-8 px-6 bg-black/70 text-zinc-200">
      <div className="mx-auto flex flex-col justify-between items-center gap-6">
        <div className="flex gap-10 text-xl">
          <Link href="/about" className="hover:text-[#ae97e7]">About</Link>
          <Link href="/developers" className="hover:text-[#ae97e7]">Developers</Link>
          <Link href="/help" className="hover:text-[#ae97e7]">Help</Link>
        </div>
        <div className="mt-8 text-center text-zinc-400 text-sm">
          &copy; {new Date().getFullYear()} ChAi TeaXt AI Help Desk System. All rights reserved.
        </div>
      </div>
    </footer>
    </div>
  );
}