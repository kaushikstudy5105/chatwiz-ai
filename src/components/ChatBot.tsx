import { useState, useEffect, useRef } from 'react';
import { X, Send, MessageCircle, History, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface Message {
  sender: 'user' | 'bot';
  content: string;
  created_at?: string;
}

interface Conversation {
  id: string;
  laptop_model: string;
  initial_issue: string;
  created_at: string;
}

export const ChatBot = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [chatStarted, setChatStarted] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [model, setModel] = useState('');
  const [issue, setIssue] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [userInput, setUserInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const fetchConversations = async () => {
    try {
      const { data, error } = await supabase
        .from('conversations')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setConversations(data || []);
    } catch (error) {
      console.error('Error fetching conversations:', error);
    }
  };

  useEffect(() => {
    if (showHistory) {
      fetchConversations();
    }
  }, [showHistory]);

  const handleNewChat = () => {
    setChatStarted(false);
    setShowHistory(false);
    setModel('');
    setIssue('');
    setMessages([]);
    setConversationId(null);
    setUserInput('');
  };

  const handleViewConversation = async (conversation: Conversation) => {
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversation.id)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const formattedMessages: Message[] = (data || []).map((msg) => ({
        sender: msg.sender as 'user' | 'bot',
        content: msg.content,
        created_at: msg.created_at,
      }));

      setConversationId(conversation.id);
      setModel(conversation.laptop_model);
      setIssue(conversation.initial_issue);
      setMessages(formattedMessages);
      setChatStarted(true);
      setShowHistory(false);
    } catch (error) {
      console.error('Error loading conversation:', error);
      toast({
        title: 'Error',
        description: 'Failed to load conversation',
        variant: 'destructive',
      });
    }
  };

  const saveMessageToDb = async (sender: 'user' | 'bot', content: string) => {
    if (!conversationId) return;
    try {
      await supabase.from('messages').insert({
        conversation_id: conversationId,
        sender,
        content,
      });
    } catch (error) {
      console.error('Error saving message:', error);
    }
  };

  // 🧠 Topic Filter: Detect if message is laptop-related
  const isLaptopRelated = (text: string) => {
    const laptopKeywords = [
      'laptop', 'notebook', 'battery', 'screen', 'keyboard', 'touchpad',
      'charger', 'boot', 'bios', 'windows', 'macbook', 'hp', 'dell',
      'lenovo', 'asus', 'acer', 'msi', 'overheating', 'power button',
      'charging', 'display', 'fan', 'hardware', 'ram', 'ssd', 'motherboard',
      'wifi', 'bluetooth', 'usb', 'trackpad'
    ];
    return laptopKeywords.some((keyword) => text.toLowerCase().includes(keyword));
  };

  // 😏 Sarcastic redirects for off-topic questions
  const sarcasticResponses = [
    "Oh sure, let’s forget about your laptop and talk about *that* instead 🙄.",
    "That’s cute. But unless your *laptop* is asking, I’m staying out of it.",
    "Fascinating topic… but I only fix things made of metal and wires.",
    "Wow, deep question — for a *therapist*. I’m just a humble laptop bot.",
    "Let’s stay on topic before your laptop gives me the silent treatment again 😏.",
    "Unless your laptop just texted you that question, I can’t really help there."
  ];

  // 🧩 Check if user input is just a number
  const isPointNumber = (text: string) => /^[0-9]+$/.test(text.trim());

  const sendMessageToAI = async (prompt: string) => {
    setLoading(true);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=AIzaSyDwXBi5BmeCmAGE_TN9S9Lg57WzJnBZCA4`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        }
      );

      const data = await response.json();
      const botReply =
        data.candidates?.[0]?.content?.parts?.[0]?.text ||
        'No response received.';

      const botMessage = { sender: 'bot' as const, content: botReply };
      setMessages((prev) => [...prev, botMessage]);
      await saveMessageToDb('bot', botReply);
    } catch (error) {
      console.error(error);
      const errorMsg = '❌ Something went wrong… please try again.';
      setMessages((prev) => [...prev, { sender: 'bot', content: errorMsg }]);
      toast({
        title: 'Error',
        description: 'Failed to get response from AI',
        variant: 'destructive',
      });
    }
    setLoading(false);
  };

  const handleStartChat = async () => {
    if (!model.trim() || !issue.trim()) {
      toast({
        title: 'Missing Information',
        description: 'Please enter both laptop model and issue.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const { data: conversation, error } = await supabase
        .from('conversations')
        .insert({
          laptop_model: model,
          initial_issue: issue,
        })
        .select()
        .single();

      if (error) throw error;

      setConversationId(conversation.id);
      const introMessage = {
        sender: 'user' as const,
        content: `Model: ${model}\nIssue: ${issue}`,
      };
      setMessages([introMessage]);
      setChatStarted(true);
      await saveMessageToDb('user', introMessage.content);

      const prompt = `You are a friendly and knowledgeable chatbot that ONLY helps users with laptop-related problems only.
If the user asks about anything unrelated to laptops, reply with a sarcastic, humorous reminder that you only discuss laptops.
Do NOT answer or give related answers to off-topic questions like health, relationships, or general knowledge.
If the user gives laptop details as unrelated info, steer them back to laptop issues with a witty remark.

Laptop model: ${model}
Reported issue: ${issue}
Provide troubleshooting steps and possible causes in 3–5 numbered points.`;

      await sendMessageToAI(prompt);
    } catch (error) {
      console.error('Error starting chat:', error);
      toast({
        title: 'Error',
        description: 'Failed to start chat session',
        variant: 'destructive',
      });
    }
  };

  const handleFollowUpMessage = async () => {
    if (!userInput.trim()) return;

    const newMessage = { sender: 'user' as const, content: userInput };
    setMessages((prev) => [...prev, newMessage]);
    await saveMessageToDb('user', userInput);

    // 🧠 If message is a point number, expand that step
    if (isPointNumber(userInput)) {
      const lastBotMsg = [...messages].reverse().find((m) => m.sender === 'bot');
      if (lastBotMsg) {
        const pointNumber = parseInt(userInput.trim(), 10);
        const pointLine = lastBotMsg.content
          .split('\n')
          .find((line) => line.trim().startsWith(`${pointNumber}.`));

        if (pointLine) {
          const prompt = `The user selected point ${pointNumber} from your previous message:
"${pointLine}"
Please elaborate this point with clear, step-by-step instructions or details about how to perform it (still keeping it laptop-related).`;
          setUserInput('');
          await sendMessageToAI(prompt);
          return;
        }
      }
    }

    // 🧩 Off-topic sarcasm
    if (!isLaptopRelated(userInput)) {
      const sarcasticReply =
        sarcasticResponses[Math.floor(Math.random() * sarcasticResponses.length)];
      const botReply = { sender: 'bot' as const, content: sarcasticReply };
      setMessages((prev) => [...prev, botReply]);
      await saveMessageToDb('bot', sarcasticReply);
      setUserInput('');
      return;
    }

    // 💬 Normal message handling
    const context = `Laptop model: ${model}
Reported issue: ${issue}

Conversation so far:
${messages.map((m) => `${m.sender === 'user' ? 'User' : 'Bot'}: ${m.content}`).join('\n')}

User says: ${userInput}
Respond helpfully, keeping it laptop-related.`;

    setUserInput('');
    await sendMessageToAI(context);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleFollowUpMessage();
    }
  };

  return (
    <>
      {!isOpen && (
        <Button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-lg hover:scale-110 transition-transform z-50"
          size="icon"
        >
          <MessageCircle className="h-6 w-6" />
        </Button>
      )}

      {isOpen && (
        <Card className="fixed bottom-6 right-6 w-[400px] h-[600px] flex flex-col shadow-2xl animate-scale-in z-50">
          <div className="flex items-center justify-between p-4 bg-primary text-primary-foreground rounded-t-lg">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5" />
              <h3 className="font-semibold">Laptop Support AI</h3>
            </div>
            <div className="flex items-center gap-2">
              {chatStarted && (
                <Button
                  onClick={handleNewChat}
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20"
                  title="New Chat"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              )}
              <Button
                onClick={() => setShowHistory(!showHistory)}
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20"
                title="Session History"
              >
                <History className="h-4 w-4" />
              </Button>
              <Button
                onClick={() => setIsOpen(false)}
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex-1 flex flex-col p-4 overflow-hidden">
            {!chatStarted ? (
              <div className="flex flex-col gap-4">
                <div className="text-center mb-2">
                  <h4 className="font-semibold text-lg mb-2">
                    Welcome! How can we help?
                  </h4>
                  <p className="text-sm text-muted-foreground">
                    Tell us about your laptop issue and we'll assist you
                  </p>
                </div>
                <Input
                  type="text"
                  placeholder="Laptop Model (e.g. HP Pavilion 15)"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
                <Textarea
                  placeholder="Describe the issue (e.g. overheating, not turning on)"
                  value={issue}
                  onChange={(e) => setIssue(e.target.value)}
                  className="min-h-[100px] resize-none"
                />
                <Button onClick={handleStartChat} className="w-full">
                  Start Chat
                </Button>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto mb-4 space-y-3">
                  {messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${
                        msg.sender === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <div
                        className={`max-w-[80%] rounded-lg px-4 py-2 ${
                          msg.sender === 'user'
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary text-secondary-foreground'
                        }`}
                      >
                        <p className="text-sm whitespace-pre-wrap">
                          {msg.content}
                        </p>
                      </div>
                    </div>
                  ))}
                  {loading && (
                    <div className="flex justify-start">
                      <div className="bg-secondary text-secondary-foreground rounded-lg px-4 py-2">
                        <p className="text-sm">🤔 Typing...</p>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                <div className="flex gap-2">
                  <Input
                    type="text"
                    placeholder="Type your message..."
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    onKeyPress={handleKeyPress}
                    disabled={loading}
                  />
                  <Button
                    onClick={handleFollowUpMessage}
                    disabled={loading || !userInput.trim()}
                    size="icon"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </>
            )}
          </div>
        </Card>
      )}
    </>
  );
};
