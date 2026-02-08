const express = require('express');
const cors = require('cors');
const http = require('http');
const socketIO = require('socket.io');
const Database = require('better-sqlite3');

const app = express();
app.use(cors());
app.use(express.json());

// SQLite Database
const db = new Database('./chat_database.db', { verbose: console.log });

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS user (
    UserID INTEGER PRIMARY KEY AUTOINCREMENT,
    UserName TEXT NOT NULL,
    UserEmail TEXT UNIQUE NOT NULL,
    UserPassword TEXT NOT NULL,
    CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id TEXT NOT NULL,
    role TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_ticket_id ON chat_messages(ticket_id);
`);

console.log('✅ SQLite database connected');

// Create HTTP server for Socket.io
const server = http.createServer(app);
const io = socketIO(server, {
  cors: {
    origin: "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

// SOCKET.IO HANDLING
io.on('connection', (socket) => {
  console.log('✅ New client connected:', socket.id);

  // Join a chat room (ticket)
  socket.on('join-chat', (data) => {
    const { ticketId, userId } = data;
    socket.join(ticketId);
    console.log(`User ${userId} joined ticket ${ticketId}`);
    
    // Load chat history from database
    try {
      const stmt = db.prepare("SELECT * FROM chat_messages WHERE ticket_id = ? ORDER BY created_at ASC");
      const results = stmt.all(ticketId);
      socket.emit('chat-history', results);
    } catch (err) {
      console.error('Error loading chat history:', err);
    }
  });

  // Handle new message
  socket.on('send-message', (data) => {
    const { ticketId, userId, role, message } = data;
    console.log('📨 New message:', { ticketId, userId, role, message });
    
    try {
      // Save user message to database
      const stmt = db.prepare("INSERT INTO chat_messages (ticket_id, role, message) VALUES (?, ?, ?)");
      const result = stmt.run(ticketId, role, message);
      const userMessageId = result.lastInsertRowid;
      
      // Emit user message to all in the room
      io.to(ticketId).emit('new-message', {
        id: userMessageId,
        ticketId,
        userId,
        role,
        message,
        timestamp: new Date().toISOString()
      });
      
      // If it's a user message, generate AI response
      if (role === 'user') {
        const aiResponses = [
          `I understand you're saying: "${message}". Let me help you with that.`,
          `Thanks for sharing: "${message}". I'll assist you step by step.`,
          `I see you mentioned: "${message}". Here's what I recommend:`,
          `Based on your question about "${message}", here's my suggestion:`,
          `I appreciate you telling me about "${message}". Let's work through this together.`
        ];
        
        const aiResponse = aiResponses[Math.floor(Math.random() * aiResponses.length)];
        
        // Save AI response after a short delay
        setTimeout(() => {
          try {
            const aiStmt = db.prepare("INSERT INTO chat_messages (ticket_id, role, message) VALUES (?, ?, ?)");
            const aiResult = aiStmt.run(ticketId, 'assistant', aiResponse);
            const aiMessageId = aiResult.lastInsertRowid;
            
            io.to(ticketId).emit('new-message', {
              id: aiMessageId,
              ticketId,
              userId: 'ai-bot',
              role: 'assistant',
              message: aiResponse,
              timestamp: new Date().toISOString()
            });
          } catch (err) {
            console.error('Error saving AI response:', err);
          }
        }, 1000);
      }
    } catch (err) {
      console.error('Error saving message:', err);
    }
  });

  socket.on('disconnect', () => {
    console.log('❌ Client disconnected:', socket.id);
  });
});

// Login endpoint
app.post('/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "All fields are required" });
  }
  
  try {
    const stmt = db.prepare("SELECT * FROM user WHERE UserEmail = ? AND UserPassword = ?");
    const result = stmt.get(email, password);
    
    if (!result) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    return res.status(200).json({ message: "Login successful", user: result });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Signup endpoint
app.post('/signup', (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: "All fields are required" });
  }
  
  try {
    const stmt = db.prepare("INSERT INTO user (UserName, UserEmail, UserPassword) VALUES (?, ?, ?)");
    const result = stmt.run(name, email, password);
    return res.status(201).json({ message: "User created successfully" });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT') {
      return res.status(400).json({ message: "Email already exists" });
    }
    return res.status(500).json({ message: err.message });
  }
});

// Add a test user (run once)
app.get('/setup-test-user', (req, res) => {
  try {
    const stmt = db.prepare("INSERT OR IGNORE INTO user (UserName, UserEmail, UserPassword) VALUES (?, ?, ?)");
    stmt.run('Test User', 'test@example.com', 'password123');
    res.json({ message: "Test user created" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

server.listen(8081, () => {
  console.log("✅ Backend listening on http://localhost:8081");
  console.log("✅ Socket.io running on ws://localhost:8081");
  console.log("✅ SQLite database: chat_database.db");
});