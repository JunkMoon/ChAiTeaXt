const express = require('express');
const cors = require('cors');
const http = require('http');
const socketIO = require('socket.io');
const mysql = require('mysql2');

const app = express();
app.use(cors());
app.use(express.json());

// MySQL Database Connection
const db = mysql.createConnection({
    host: "sql3.freesqldatabase.com",
    user: "sql3816577",
    password: "8GcBgxGUBq",
    database: "sql3816577"
});

// Connect to MySQL
db.connect((err) => {
    if (err) {
        console.error(' MySQL connection failed:', err.message);
        return;
    }
    console.log(' MySQL database connected');
    console.log(' Database:', db.config.database);
});

// Database helper function
const query = (sql, params) => {
    return new Promise((resolve, reject) => {
        db.query(sql, params, (err, results) => {
            if (err) {
                console.error('SQL Error:', err.message);
                console.error('SQL Query:', sql);
                reject(err);
            } else {
                console.log('SQL Success:', sql);
                resolve(results);
            }
        });
    });
};

// Create HTTP server for Socket.io
const server = http.createServer(app);
const io = socketIO(server, {
    cors: {
        origin: "http://localhost:3000",
        methods: ["GET", "POST"]
    }
});

// Track message processing
const processingTickets = new Set();

// SOCKET.IO HANDLING
io.on('connection', (socket) => {
    console.log(' New client connected:', socket.id);

    // Join a chat room (ticket)
    socket.on('join-chat', async (data) => {
        const { ticketId, userId } = data;
        socket.join(ticketId);
        console.log(`📝 User ${userId} joined ticket ${ticketId}`);
        
        try {
            // Check if ticket exists in tickets table
            console.log(`🔍 Checking if ticket ${ticketId} exists...`);
            const existingTickets = await query(
                "SELECT * FROM tickets WHERE ticket_id = ?",
                [ticketId]
            );
            
            // If ticket doesn't exist, create it
            if (existingTickets.length === 0) {
                console.log(`➕ Creating new ticket ${ticketId} in tickets table...`);
                await query(
                    "INSERT INTO tickets (ticket_id, status) VALUES (?, 'open')",
                    [ticketId]
                );
                console.log(`✅ Ticket ${ticketId} created in tickets table`);
            } else {
                console.log(`✓ Ticket ${ticketId} already exists in tickets table`);
            }
            
            // Load chat history from AIChat table
            try {
                const results = await query(
                    "SELECT * FROM AIChat WHERE ticket_id = ? ORDER BY created_at ASC",
                    [ticketId]
                );
                socket.emit('chat-history', results);
            } catch (err) {
                console.error('Error loading chat history:', err.message);
            }
            
        } catch (err) {
            console.error('Error in join-chat:', err.message);
        }
    });

    // Handle initial AI message
    socket.on('initial-message', async (data) => {
        const { ticketId, message } = data;
        console.log(`🤖 Initial AI message for ticket ${ticketId}`);
        
        try {
            await query(
                "INSERT INTO AIChat (ticket_id, role, message) VALUES (?, 'assistant', ?)",
                [ticketId, message]
            );
        } catch (err) {
            console.error('Error saving initial message:', err.message);
        }
    });

    // Handle ticket details (description, device_info, category)
    socket.on('ticket-details', async (data) => {
        const { ticketId, type, value } = data;
        console.log(`📝 Updating ticket ${ticketId}: ${type} = ${value}`);
        
        try {
            // Update the tickets table with the collected information
            switch(type) {
                case 'description':
                    await query(
                        "UPDATE tickets SET description = ? WHERE ticket_id = ?",
                        [value, ticketId]
                    );
                    console.log(`✅ Updated description for ticket ${ticketId}: ${value}`);
                    break;
                    
                case 'device_info':
                    await query(
                        "UPDATE tickets SET device_info = ? WHERE ticket_id = ?",
                        [value, ticketId]
                    );
                    console.log(`✅ Updated device_info for ticket ${ticketId}: ${value}`);
                    break;
                    
                case 'category':
                    await query(
                        "UPDATE tickets SET category = ?, status = 'in_progress' WHERE ticket_id = ?",
                        [value, ticketId]
                    );
                    console.log(`✅ Updated category for ticket ${ticketId}: ${value}`);
                    console.log(`✅ Ticket ${ticketId} status changed to 'in_progress'`);
                    break;
            }
        } catch (err) {
            console.error(`❌ Error updating ${type} in tickets table:`, err.message);
        }
    });

    // Handle AI assistant messages
    socket.on('assistant-message', async (data) => {
        const { ticketId, message } = data;
        
        try {
            await query(
                "INSERT INTO AIChat (ticket_id, role, message) VALUES (?, 'assistant', ?)",
                [ticketId, message]
            );
            console.log(`✅ AI message saved for ticket ${ticketId}`);
        } catch (err) {
            console.error('Error saving AI message:', err.message);
        }
    });

    // Handle new message
    socket.on('send-message', async (data) => {
        const { ticketId, userId, role, message, metadata } = data;
        
        if (processingTickets.has(ticketId)) {
            console.log(`⏸️ Skipping duplicate for ${ticketId}`);
            return;
        }
        
        processingTickets.add(ticketId);
        console.log(`📨 New ${role} message for ticket ${ticketId}: ${message}`);
        
        try {
            // Save message to AIChat table
            const result = await query(
                "INSERT INTO AIChat (ticket_id, role, message) VALUES (?, ?, ?)",
                [ticketId, role, message]
            );
            
            const messageId = result.insertId;
            
            // Emit message back to clients
            io.to(ticketId).emit('new-message', {
                id: messageId,
                ticketId,
                userId,
                role,
                message,
                timestamp: new Date().toISOString()
            });
            
            console.log(`✅ Message saved to AIChat table for ticket ${ticketId}`);
            
            // Generate AI response for user messages (after initial flow)
            if (role === 'user') {
                // Check if ticket has category (initial flow complete)
                const ticketCheck = await query(
                    "SELECT category FROM tickets WHERE ticket_id = ?",
                    [ticketId]
                );
                
                if (ticketCheck.length > 0 && ticketCheck[0].category) {
                    setTimeout(async () => {
                        try {
                            const aiResponse = "I understand. Let me help you with that issue.";
                            
                            const aiResult = await query(
                                "INSERT INTO AIChat (ticket_id, role, message) VALUES (?, 'assistant', ?)",
                                [ticketId, aiResponse]
                            );
                            const aiMessageId = aiResult.insertId;
                            
                            io.to(ticketId).emit('new-message', {
                                id: aiMessageId,
                                ticketId,
                                userId: 'ai-bot',
                                role: 'assistant',
                                message: aiResponse,
                                timestamp: new Date().toISOString()
                            });
                            
                            console.log(`✅ AI response generated for ticket ${ticketId}`);
                        } catch (err) {
                            console.error('Error generating AI response:', err.message);
                        } finally {
                            processingTickets.delete(ticketId);
                        }
                    }, 1000);
                } else {
                    processingTickets.delete(ticketId);
                }
            } else {
                processingTickets.delete(ticketId);
            }
        } catch (err) {
            console.error('❌ Error saving message:', err.message);
            processingTickets.delete(ticketId);
        }
    });

    socket.on('disconnect', () => {
        console.log(' Client disconnected:', socket.id);
    });
});

// ========== REST API ENDPOINTS ==========

// Check all tickets in the database
app.get('/api/tickets', async (req, res) => {
    try {
        const tickets = await query("SELECT * FROM tickets ORDER BY created_at DESC");
        res.json({ success: true, tickets });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Get specific ticket with chat history
app.get('/api/tickets/:ticketId', async (req, res) => {
    const { ticketId } = req.params;
    
    try {
        // Get ticket info from tickets table
        const tickets = await query(
            "SELECT * FROM tickets WHERE ticket_id = ?",
            [ticketId]
        );
        
        if (tickets.length === 0) {
            return res.status(404).json({ success: false, message: "Ticket not found" });
        }
        
        // Get chat history from AIChat table
        const messages = await query(
            "SELECT * FROM AIChat WHERE ticket_id = ? ORDER BY created_at ASC",
            [ticketId]
        );
        
        res.json({ 
            success: true, 
            ticket: tickets[0], 
            messages 
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Manual ticket creation endpoint (for testing)
app.post('/api/tickets/create', async (req, res) => {
    const { ticketId, description, device_info, category } = req.body;
    
    try {
        const result = await query(
            "INSERT INTO tickets (ticket_id, description, device_info, category, status) VALUES (?, ?, ?, ?, 'open')",
            [ticketId, description, device_info, category]
        );
        
        res.json({ 
            success: true, 
            message: "Ticket created manually",
            ticketId,
            insertId: result.insertId
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Test endpoint to verify database connection
app.get('/api/test-db', async (req, res) => {
    try {
        // Test tickets table
        const tickets = await query("SELECT COUNT(*) as count FROM tickets");
        
        // Test AIChat table
        const messages = await query("SELECT COUNT(*) as count FROM AIChat");
        
        res.json({
            success: true,
            database: 'sql3816577',
            tickets_count: tickets[0].count,
            messages_count: messages[0].count,
            message: "Database connection successful"
        });
    } catch (err) {
        res.status(500).json({ 
            success: false, 
            error: err.message,
            message: "Database test failed"
        });
    }
});

// Login endpoint
app.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ message: "All fields are required" });
    }
    
    try {
        const results = await query(
            "SELECT * FROM user WHERE UserEmail = ? AND UserPassword = ?",
            [email, password]
        );
        
        if (results.length === 0) {
            return res.status(401).json({ message: "Invalid email or password" });
        }
        return res.status(200).json({ message: "Login successful", user: results[0] });
    } catch (err) {
        return res.status(500).json({ message: err.message });
    }
});

// Signup endpoint
app.post('/signup', async (req, res) => {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
        return res.status(400).json({ message: "All fields are required" });
    }
    
    try {
        const result = await query(
            "INSERT INTO user (UserName, UserEmail, UserPassword) VALUES (?, ?, ?)",
            [name, email, password]
        );
        return res.status(201).json({ 
            message: "User created successfully",
            userId: result.insertId 
        });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ message: "Email already exists" });
        }
        return res.status(500).json({ message: err.message });
    }
});

// Health check endpoint
app.get('/health', (req, res) => {
    db.ping((err) => {
        if (err) {
            return res.status(500).json({ 
                status: 'error', 
                message: 'Database connection failed',
                error: err.message 
            });
        }
        res.json({ 
            status: 'ok', 
            message: 'Server and database are running',
            time: new Date().toISOString()
        });
    });
});

// Start server
server.listen(8081, () => {
    console.log("🚀 Backend listening on http://localhost:8081");
    console.log("🔌 Socket.io running on ws://localhost:8081");
    console.log("\n📊 Debug endpoints:");
    console.log("  GET  http://localhost:8081/api/tickets - List all tickets");
    console.log("  GET  http://localhost:8081/api/tickets/{ticketId} - Get specific ticket");
    console.log("  GET  http://localhost:8081/api/test-db - Test database connection");
    console.log("  POST http://localhost:8081/api/tickets/create - Manually create ticket");
    console.log("  GET  http://localhost:8081/health - Health check");
});