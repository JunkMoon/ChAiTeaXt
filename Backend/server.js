const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const http = require('http');
const socketIO = require('socket.io');

const app = express();
app.use(cors());
app.use(express.json());

const db = mysql.createConnection({
    host: "sql3.freesqldatabase.com", 
    user: "sql3816577",
    password: "8GcBgxGUBq",
    database: "sql3816577"
});

db.connect((err) => {
    if (err) {
        console.error('Database connection failed:', err);
        return;
    }
    console.log('Connected to database');
});

const query = (sql, params) => {
    return new Promise((resolve, reject) => {
        db.query(sql, params, (err, results) => {
            if (err) {
                console.error('SQL Error:', err.message);
                reject(err);
            } else {
                resolve(results);
            }
        });
    });
};

const server = http.createServer(app);
const io = socketIO(server, {
    cors: {
        origin: "http://localhost:3000",
        methods: ["GET", "POST"]
    }
});

app.post('/signup', (req, res) => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
        return res.status(400).json({ message: "All fields are required" });
    }
    const sql = "INSERT INTO user (UserName, UserEmail, UserPassword) VALUES (?, ?, ?)";
    db.query(sql, [name, email, password], (err, result) => {
        if (err) return res.status(500).json({ message: err.sqlMessage || "Database error" });
        return res.status(201).json({ message: "User created successfully" });
    });
});

app.post('/login', (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ message: "All fields are required" });
    }

    const sql = "SELECT * FROM user WHERE UserEmail = ? AND UserPassword = ?";
    db.query(sql, [email, password], (err, result) => {
        if (err) return res.status(500).json({ message: err.sqlMessage || "Database error" });
        if (result.length === 0) return res.status(401).json({ message: "Invalid email or password" });

        return res.status(200).json({ message: "Login successful", user: result[0] });
    });
});

// Original endpoints from first version
app.get('/user', (req, res) => {
    const sql = `
        SELECT
            UserID AS userid,
            UserName AS username,
            UserEmail AS email
        FROM sql3816577.user`;
    db.query(sql, (err, data) => {
        if(err) return res.json(err);
        return res.json(data);
    })
});

app.get('/tickets', (req, res) => {
    const sql = `
        SELECT
            ticketID as ticketid,
            role as role,
            UserID as userid,
            description as description,
            deviceInfo as deviceinfo,
            category as category,
            status as status,
            createdAt as createdat,
            updatedAt as updatedat
        FROM sql3816577.tickets`;
    db.query(sql, (err, data) => {
        if(err) return res.json(err);
        return res.json(data);
    })
});

app.get('/chatMessages', (req, res) => {
    const sql = `
        SELECT
            ticketID as ticketid,
            role as role,
            UserID as userid,
            chatMessages as chatmessages,
            createdAt as createdat
        FROM sql3816577.chatMessages`;
    db.query(sql, (err, data) => {
        if(err) return res.json(err);
        return res.json(data);
    })
});

app.get('/', (req, res) => {
    return res.json("From Backend Side");
});

// Socket.io handling
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    socket.on('joinChat', async ({ ticketId, userId }) => {
        try {
            socket.join(ticketId);
            console.log(`User ${userId} joined ticket ${ticketId}`);
            
            const existingTicket = await query(
                "SELECT * FROM tickets WHERE ticketID = ?",
                [ticketId]
            );
            
            const chatHistory = await query(
                "SELECT * FROM chatMessages WHERE ticketID = ? ORDER BY createdAt ASC",
                [ticketId]
            );

            if (chatHistory.length === 0) {
                const welcomeMessage = "Hello, what is the problem you are facing today?";
                await query(
                    "INSERT INTO chatMessages (ticketID, role, chatMessages, UserID, createdAt) VALUES (?, 'assistant', ?, ?, NOW())",
                    [ticketId, welcomeMessage, userId || null]
                );
                
                chatHistory.push({
                    ticketID: ticketId,
                    role: 'assistant',
                    chatMessages: welcomeMessage,
                    createdAt: new Date().toISOString()
                });
            }

            socket.emit('chatHistory', chatHistory);

        } catch (err) {
            console.error('Error in joinChat:', err.message);
        }
    });

    socket.on('sendMessage', async (data) => {
        const { ticketId, userId, message } = data;
        
        try {
            console.log(`User message for ${ticketId}: ${message}`);
            
            // Save user message
            await query(
                "INSERT INTO chatMessages (ticketID, role, chatMessages, UserID, createdAt) VALUES (?, 'user', ?, ?, NOW())",
                [ticketId, message, userId || null]
            );
            
            // Get ticket to check current state
            const ticket = await query(
                "SELECT * FROM tickets WHERE ticketID = ?",
                [ticketId]
            );
            
            let aiResponse = "";
            let description = "";
            let deviceInfo = "";
            let category = "";
            let status = "inprogress";
            
            if (ticket.length === 0) {
                // First message - set as description
                description = message;
                aiResponse = "Before we move forward, what device or system are you having issues with? (If unsure, say 'Unsure')";
                
                await query(
                    `INSERT INTO tickets (ticketID, UserID, description, deviceInfo, category, status, createdAt, updatedAt)
                    VALUES (?, ?, ?, '', '', 'inprogress', NOW(), NOW())`,
                    [ticketId, userId || null, description]
                );
            } else {
                description = ticket[0].description || "";
                deviceInfo = ticket[0].deviceInfo || "";
                category = ticket[0].category || "";
                
                if (!description) {
                    // Set description
                    description = message;
                    aiResponse = "Before we move forward, what device or system are you having issues with? (If unsure, say 'Unsure')";
                } else if (!deviceInfo) {
                    // Set device info
                    deviceInfo = message;
                    aiResponse = "Do you know if this is a hardware or software issue? (If unsure, say 'Unsure')";
                } else if (!category) {
                    // Set category
                    category = message;
                    aiResponse = "Thank you for providing this information. Now I can help you better. Please describe your issue in more detail.";
                    status = "open";
                } else {
                    // After initial flow
                    aiResponse = "I understand. Let me help you with that issue.";
                    status = "open";
                }
                
                await query(
                    `UPDATE tickets SET 
                        description = ?,
                        deviceInfo = ?,
                        category = ?,
                        status = ?,
                        updatedAt = NOW()
                    WHERE ticketID = ?`,
                    [description, deviceInfo, category, status, ticketId]
                );
            }
            
            // Save AI response
            await query(
                "INSERT INTO chatMessages (ticketID, role, chatMessages, UserID, createdAt) VALUES (?, 'assistant', ?, NULL, NOW())",
                [ticketId, aiResponse]
            );
            
            // Send both messages back
            const userMessage = {
                id: Date.now(),
                ticketId,
                role: 'user',
                userId,
                message: message,
                timestamp: new Date().toISOString()
            };
            
            const assistantMessage = {
                id: Date.now() + 1,
                ticketId,
                role: 'assistant',
                userId: 'ai-bot',
                message: aiResponse,
                timestamp: new Date().toISOString()
            };
            
            socket.emit('newMessage', userMessage);
            setTimeout(() => {
                socket.emit('newMessage', assistantMessage);
                socket.emit('ticketUpdated', {
                    ticketId,
                    description,
                    deviceInfo,
                    category,
                    status
                });
            }, 500);
            
        } catch (err) {
            console.error('Error in sendMessage:', err.message);
        }
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

// API endpoints
app.get('/api/tickets/:ticketId', async (req, res) => {
    const { ticketId } = req.params;
    
    try {
        const tickets = await query(
            "SELECT * FROM tickets WHERE ticketID = ?",
            [ticketId]
        );
        
        if (tickets.length === 0) {
            return res.status(404).json({ success: false, message: "Ticket not found" });
        }
        
        const messages = await query(
            "SELECT * FROM chatMessages WHERE ticketID = ? ORDER BY createdAt ASC",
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

app.get('/api/tickets', async (req, res) => {
    try {
        const tickets = await query("SELECT * FROM tickets ORDER BY createdAt DESC");
        res.json({ success: true, tickets });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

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
            message: 'Server running',
            time: new Date().toISOString()
        });
    });
});

server.listen(8081, () => {
    console.log("Server listening on http://localhost:8081");
});