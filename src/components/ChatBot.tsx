import { useState, useEffect, useRef } from 'react';
import { X, Send, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface Message {
  sender: 'user' | 'bot';
  content: string;
}

export const ChatBot = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [chatStarted, setChatStarted] = useState(false);
  const [model, setModel] = useState('');
  const [issue, setIssue] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [userInput, setUserInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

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
      // Create conversation in database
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

      const prompt = `You are a friendly and knowledgeable chatbot designed to assist users with laptop issues only.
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

    const context = `Laptop model: ${model}
Reported issue: ${issue}

Conversation so far:
${messages.map((m) => `${m.sender === 'user' ? 'User' : 'Bot'}: ${m.content}`).join('\n')}

User says: ${userInput}
Respond naturally, in numbered list format, keeping it laptop-related.`;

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
      {/* Floating Chat Button */}
      {!isOpen && (
        <Button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-lg hover:scale-110 transition-transform z-50"
          size="icon"
        >
          <MessageCircle className="h-6 w-6" />
        </Button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <Card className="fixed bottom-6 right-6 w-[400px] h-[600px] flex flex-col shadow-2xl animate-scale-in z-50">
          {/* Header */}
          <div className="flex items-center justify-between p-4 bg-primary text-primary-foreground rounded-t-lg">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5" />
              <h3 className="font-semibold">Laptop Support AI</h3>
            </div>
            <Button
              onClick={() => setIsOpen(false)}
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Body */}
          <div className="flex-1 flex flex-col p-4 overflow-hidden">
            {!chatStarted ? (
              <div className="flex flex-col gap-4">
                <div className="text-center mb-2">
                  <h4 className="font-semibold text-lg mb-2">Welcome! How can we help?</h4>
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
                {/* Messages */}
                <div className="flex-1 overflow-y-auto mb-4 space-y-3">
                  {messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-lg px-4 py-2 ${
                          msg.sender === 'user'
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary text-secondary-foreground'
                        }`}
                      >
                        <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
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

                {/* Input */}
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
