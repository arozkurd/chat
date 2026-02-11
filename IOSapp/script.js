// Global Chat App with Firebase - Real Online Chat

// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyDemoKey-ReplaceWithYourActualKey",
    authDomain: "global-chat-demo.firebaseapp.com",
    databaseURL: "https://global-chat-demo-default-rtdb.firebaseio.com",
    projectId: "global-chat-demo",
    storageBucket: "global-chat-demo.appspot.com",
    messagingSenderId: "123456789",
    appId: "1:123456789:web:abcdef123456"
};

class GlobalChatApp {
    constructor() {
        this.userName = '';
        this.userId = '';
        this.db = null;
        this.messagesRef = null;
        this.usersRef = null;
        this.typingRef = null;
        this.messageListeners = [];
        this.typingTimeout = null;
        
        this.init();
    }
    
    init() {
        this.cacheElements();
        this.attachEventListeners();
        this.initFirebase();
    }
    
    cacheElements() {
        // Screens
        this.nameScreen = document.getElementById('nameScreen');
        this.chatScreen = document.getElementById('chatScreen');
        
        // Name entry
        this.nameInput = document.getElementById('nameInput');
        this.joinBtn = document.getElementById('joinBtn');
        this.liveCountEl = document.getElementById('liveCount');
        
        // Chat
        this.messagesContainer = document.getElementById('messagesContainer');
        this.messageInput = document.getElementById('messageInput');
        this.sendBtn = document.getElementById('sendBtn');
        this.backBtn = document.getElementById('backBtn');
        this.onlineCountEl = document.getElementById('onlineCount');
        this.charCountEl = document.getElementById('charCount');
        this.typingIndicator = document.getElementById('typingIndicator');
        
        // Modal
        this.leaveModal = document.getElementById('leaveModal');
        this.cancelLeaveBtn = document.getElementById('cancelLeaveBtn');
        this.confirmLeaveBtn = document.getElementById('confirmLeaveBtn');
        
        // Loading
        this.loadingOverlay = document.getElementById('loadingOverlay');
    }
    
    attachEventListeners() {
        // Name entry
        this.joinBtn.addEventListener('click', () => this.handleJoinChat());
        this.nameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.handleJoinChat();
        });
        this.nameInput.addEventListener('input', () => this.validateNameInput());
        
        // Chat
        this.sendBtn.addEventListener('click', () => this.handleSendMessage());
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.handleSendMessage();
            }
        });
        this.messageInput.addEventListener('input', () => {
            this.updateCharCount();
            this.handleTyping();
        });
        this.backBtn.addEventListener('click', () => this.showLeaveModal());
        
        // Modal
        this.cancelLeaveBtn.addEventListener('click', () => this.hideLeaveModal());
        this.confirmLeaveBtn.addEventListener('click', () => this.handleLeaveChat());
        
        // Click outside modal
        this.leaveModal.addEventListener('click', (e) => {
            if (e.target === this.leaveModal || e.target.classList.contains('modal-backdrop')) {
                this.hideLeaveModal();
            }
        });
    }
    
    initFirebase() {
        try {
            // Initialize Firebase
            firebase.initializeApp(firebaseConfig);
            this.db = firebase.database();
            
            // Setup references
            this.messagesRef = this.db.ref('messages');
            this.usersRef = this.db.ref('users');
            this.typingRef = this.db.ref('typing');
            
            // Listen for online users count
            this.usersRef.on('value', (snapshot) => {
                const count = snapshot.numChildren();
                this.updateOnlineCount(count);
            });
            
            console.log('Firebase initialized successfully');
        } catch (error) {
            console.error('Firebase initialization error:', error);
            this.showError('Could not connect to server. Using demo mode.');
        }
    }
    
    validateNameInput() {
        const name = this.nameInput.value.trim();
        this.joinBtn.disabled = name.length < 2 || name.length > 20;
    }
    
    async handleJoinChat() {
        const name = this.nameInput.value.trim();
        
        if (name.length < 2) {
            this.showError('Name must be at least 2 characters');
            return;
        }
        
        if (name.length > 20) {
            this.showError('Name must be less than 20 characters');
            return;
        }
        
        this.showLoading();
        
        try {
            this.userName = name;
            this.userId = this.generateUserId();
            
            // Register user as online
            await this.registerUser();
            
            // Switch to chat
            this.hideLoading();
            this.switchScreen('chat');
            
            // Setup message listener
            this.listenForMessages();
            
            // Setup typing listener
            this.listenForTyping();
            
            // Send join message
            this.sendSystemMessage(`${this.userName} joined the chat`);
            
            // Focus input
            this.messageInput.focus();
            
            // Clean up old messages (keep last 100)
            this.cleanupOldMessages();
            
        } catch (error) {
            console.error('Join error:', error);
            this.hideLoading();
            this.showError('Could not join chat. Please try again.');
        }
    }
    
    async registerUser() {
        const userRef = this.usersRef.child(this.userId);
        
        await userRef.set({
            name: this.userName,
            joinedAt: firebase.database.ServerValue.TIMESTAMP
        });
        
        // Remove user on disconnect
        userRef.onDisconnect().remove();
    }
    
    listenForMessages() {
        // Load last 50 messages initially
        this.messagesRef.limitToLast(50).on('child_added', (snapshot) => {
            const message = snapshot.val();
            if (message) {
                this.displayMessage(message);
            }
        });
    }
    
    listenForTyping() {
        this.typingRef.on('value', (snapshot) => {
            const typingUsers = [];
            snapshot.forEach((child) => {
                const data = child.val();
                if (data.userId !== this.userId && data.name) {
                    typingUsers.push(data.name);
                }
            });
            
            this.updateTypingIndicator(typingUsers);
        });
    }
    
    updateTypingIndicator(users) {
        if (users.length === 0) {
            this.typingIndicator.classList.add('hidden');
        } else {
            this.typingIndicator.classList.remove('hidden');
            const usersText = users.length === 1 
                ? `${users[0]} is typing...`
                : users.length === 2
                ? `${users[0]} and ${users[1]} are typing...`
                : `${users.slice(0, 2).join(', ')} and ${users.length - 2} others are typing...`;
            
            this.typingIndicator.querySelector('.typing-users').textContent = usersText;
        }
    }
    
    handleTyping() {
        if (!this.userId) return;
        
        // Clear existing timeout
        if (this.typingTimeout) {
            clearTimeout(this.typingTimeout);
        }
        
        // Set typing status
        const typingUserRef = this.typingRef.child(this.userId);
        typingUserRef.set({
            name: this.userName,
            userId: this.userId,
            timestamp: firebase.database.ServerValue.TIMESTAMP
        });
        
        // Remove typing status after 2 seconds of inactivity
        this.typingTimeout = setTimeout(() => {
            typingUserRef.remove();
        }, 2000);
        
        // Remove on disconnect
        typingUserRef.onDisconnect().remove();
    }
    
    async handleSendMessage() {
        const text = this.messageInput.value.trim();
        
        if (!text) return;
        
        // Remove typing indicator
        if (this.typingTimeout) {
            clearTimeout(this.typingTimeout);
            this.typingRef.child(this.userId).remove();
        }
        
        try {
            await this.messagesRef.push({
                userId: this.userId,
                userName: this.userName,
                text: text,
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                color: this.getAvatarColor(this.userName)
            });
            
            this.messageInput.value = '';
            this.updateCharCount();
            
        } catch (error) {
            console.error('Send message error:', error);
            this.showError('Could not send message. Please try again.');
        }
    }
    
    async sendSystemMessage(text) {
        try {
            await this.messagesRef.push({
                userId: 'system',
                userName: 'System',
                text: text,
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                isSystem: true
            });
        } catch (error) {
            console.error('System message error:', error);
        }
    }
    
    displayMessage(message) {
        const messageEl = document.createElement('div');
        const isSent = message.userId === this.userId;
        const isSystem = message.isSystem || message.userId === 'system';
        
        messageEl.className = `message ${isSent ? 'sent' : isSystem ? 'system' : 'received'}`;
        
        if (!isSent && !isSystem) {
            const headerEl = document.createElement('div');
            headerEl.className = 'message-header';
            
            const avatarEl = document.createElement('div');
            avatarEl.className = 'user-avatar';
            avatarEl.style.background = message.color || this.getAvatarColor(message.userName);
            avatarEl.textContent = message.userName.charAt(0).toUpperCase();
            
            const nameEl = document.createElement('span');
            nameEl.className = 'user-name';
            nameEl.textContent = message.userName;
            nameEl.style.color = message.color || this.getAvatarColor(message.userName);
            
            headerEl.appendChild(avatarEl);
            headerEl.appendChild(nameEl);
            messageEl.appendChild(headerEl);
        }
        
        const bubbleEl = document.createElement('div');
        bubbleEl.className = 'message-bubble';
        bubbleEl.textContent = message.text;
        messageEl.appendChild(bubbleEl);
        
        if (!isSystem) {
            const timeEl = document.createElement('div');
            timeEl.className = 'message-time';
            timeEl.textContent = this.formatTime(message.timestamp);
            messageEl.appendChild(timeEl);
        }
        
        // Remove welcome message if exists
        const welcomeMsg = this.messagesContainer.querySelector('.welcome-message');
        if (welcomeMsg) welcomeMsg.remove();
        
        this.messagesContainer.appendChild(messageEl);
        this.scrollToBottom();
    }
    
    async handleLeaveChat() {
        try {
            // Send leave message
            await this.sendSystemMessage(`${this.userName} left the chat`);
            
            // Remove user
            await this.usersRef.child(this.userId).remove();
            
            // Remove typing status
            await this.typingRef.child(this.userId).remove();
            
            // Cleanup listeners
            this.messagesRef.off();
            this.usersRef.off();
            this.typingRef.off();
            
            this.hideLeaveModal();
            
            setTimeout(() => {
                this.switchScreen('name');
                this.nameInput.value = '';
                this.messageInput.value = '';
                this.userName = '';
                this.userId = '';
                
                // Clear messages
                this.messagesContainer.innerHTML = `
                    <div class="welcome-message">
                        <div class="welcome-content">
                            <div class="welcome-icon">✨</div>
                            <h3>Welcome to the global conversation</h3>
                            <p>Real people from around the world. Be respectful, be yourself.</p>
                        </div>
                    </div>
                `;
            }, 500);
            
        } catch (error) {
            console.error('Leave error:', error);
            this.hideLeaveModal();
        }
    }
    
    async cleanupOldMessages() {
        try {
            const snapshot = await this.messagesRef.once('value');
            const messages = [];
            
            snapshot.forEach((child) => {
                messages.push({
                    key: child.key,
                    timestamp: child.val().timestamp
                });
            });
            
            // Keep only last 100 messages
            if (messages.length > 100) {
                messages.sort((a, b) => a.timestamp - b.timestamp);
                const toDelete = messages.slice(0, messages.length - 100);
                
                for (const msg of toDelete) {
                    await this.messagesRef.child(msg.key).remove();
                }
            }
        } catch (error) {
            console.error('Cleanup error:', error);
        }
    }
    
    showLeaveModal() {
        this.leaveModal.classList.add('active');
    }
    
    hideLeaveModal() {
        this.leaveModal.classList.remove('active');
    }
    
    switchScreen(screen) {
        if (screen === 'name') {
            this.nameScreen.classList.add('active');
            this.chatScreen.classList.remove('active');
        } else {
            this.nameScreen.classList.remove('active');
            this.chatScreen.classList.add('active');
        }
    }
    
    showLoading() {
        this.loadingOverlay.classList.add('active');
    }
    
    hideLoading() {
        this.loadingOverlay.classList.remove('active');
    }
    
    updateCharCount() {
        const count = this.messageInput.value.length;
        this.charCountEl.textContent = count;
    }
    
    updateOnlineCount(count) {
        this.liveCountEl.textContent = count;
        this.onlineCountEl.textContent = count;
    }
    
    getAvatarColor(userName) {
        const colors = [
            '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A',
            '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E2',
            '#F8B739', '#52B788', '#FF006E', '#00F3FF',
            '#8338EC', '#FB5607', '#06FFA5'
        ];
        
        let hash = 0;
        for (let i = 0; i < userName.length; i++) {
            hash = userName.charCodeAt(i) + ((hash << 5) - hash);
        }
        
        return colors[Math.abs(hash) % colors.length];
    }
    
    formatTime(timestamp) {
        if (!timestamp) return 'Just now';
        
        const now = Date.now();
        const diff = Math.floor((now - timestamp) / 1000); // seconds
        
        if (diff < 60) return 'Just now';
        if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
        if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
        
        const date = new Date(timestamp);
        return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
    
    scrollToBottom() {
        setTimeout(() => {
            this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
        }, 100);
    }
    
    generateUserId() {
        return 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }
    
    showError(message) {
        alert(message);
    }
}

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new GlobalChatApp();
});

// Service Worker for offline support (optional)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
            // Service worker registration failed, no problem
        });
    });
}
