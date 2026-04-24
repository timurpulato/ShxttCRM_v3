import React, { useState, useEffect, useRef } from "react";
import { collection, query, orderBy, onSnapshot, limit, doc, updateDoc, getDoc, setDoc } from "firebase/firestore";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { db, auth, googleProvider } from "./lib/firebase";
import { 
  Send, 
  MessageCircle, 
  MoreVertical, 
  Search, 
  Bot, 
  Instagram, 
  Users, 
  LayoutDashboard, 
  Filter, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Phone, 
  MapPin, 
  Calendar,
  MoreHorizontal,
  ChevronRight,
  LogOut,
  UserPlus,
  Trash2,
  ShieldCheck,
  UserCheck,
  Zap
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

type View = "dashboard" | "chats" | "leads" | "staff";

interface UserProfile {
  fullName: string;
  phone: string;
  dob: string;
  role: string;
  isComplete: boolean;
}

interface Lead {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  dob: string;
  direction?: string;
  status: "new" | "contacted" | "qualified" | "negotiating" | "won" | "lost";
  platform: "telegram" | "facebook_form" | "manual" | "facebook" | "webhook";
  source: string;
  operatorId?: string;
  operatorName?: string;
  createdAt: any;
  updatedAt: any;
}

interface Chat {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  lastMessage: string;
  platform: "telegram";
  unreadCount?: number;
  leadId?: string;
  updatedAt: any;
}

interface Message {
  id: string;
  text: string;
  sender: "admin" | "user";
  platform: string;
  chatId: string;
  timestamp: any;
}

interface Operator {
  id: string;
  name: string;
  phone: string;
  dob: string;
  address: string;
  role: string;
  activeLeads: number;
  wonLeads: number;
}

const statusLabels: Record<Lead["status"], { label: string; color: string; bg: string }> = {
  new: { label: "Yangi", color: "text-blue-600", bg: "bg-blue-50" },
  contacted: { label: "Bog'lanilgan", color: "text-orange-600", bg: "bg-orange-50" },
  qualified: { label: "Saralangan", color: "text-purple-600", bg: "bg-purple-50" },
  negotiating: { label: "Muzokara", color: "text-indigo-600", bg: "bg-indigo-50" },
  won: { label: "Yutilgan", color: "text-emerald-600", bg: "bg-emerald-50" },
  lost: { label: "Yutqazilgan", color: "text-slate-600", bg: "bg-slate-100" },
};

export default function App() {
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [onboardingForm, setOnboardingForm] = useState({ fullName: "", phone: "", dob: "", role: "" });
  
  const [chats, setChats] = useState<Chat[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [botStatus, setBotStatus] = useState<any>(null);
  const [showAddLead, setShowAddLead] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [leadToDelete, setLeadToDelete] = useState<string | null>(null);
  const [newLead, setNewLead] = useState({ fullName: "", phone: "", address: "", dob: "", direction: "", operatorId: "" });
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isAdminEmail = user?.email === "timurpulatov29@gmail.com";

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const profileRef = doc(db, "users", u.uid);
        const snap = await getDoc(profileRef);
        if (snap.exists()) {
          const profile = snap.data() as UserProfile;
          setUserProfile(profile);
          if (!profile.isComplete) setShowOnboarding(true);
        } else {
          setShowOnboarding(true);
          setOnboardingForm(prev => ({ ...prev, fullName: u.displayName || "", role: u.email === "timurpulatov29@gmail.com" ? "admin" : "operator" }));
        }
      }
      setLoadingAuth(false);
    });
    return unsub;
  }, []);

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Login bug:", err);
    }
  };

  const handleOnboardingSubmit = async () => {
    if (!user) return;
    try {
      const profile = { ...onboardingForm, isComplete: true };
      await setDoc(doc(db, "users", user.uid), profile);
      setUserProfile(profile);
      setShowOnboarding(false);
      
      // Also add as operator if they are an operator
      if (profile.role === 'operator' || profile.role === 'manager') {
        await setDoc(doc(db, "operators", user.uid), {
          name: profile.fullName,
          phone: profile.phone,
          dob: profile.dob,
          role: profile.role,
          activeLeads: 0,
          wonLeads: 0,
          address: "" // Initial address empty
        }, { merge: true });
      }
    } catch (err) {
      console.error("Profile save error:", err);
    }
  };

  const activeChat = chats.find(c => c.id === activeChatId);

  // Fetch bot status
  useEffect(() => {
    fetch("/api/bot-status")
      .then(async res => {
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          return res.json();
        }
        return null;
      })
      .then(data => {
        if (data) setBotStatus(data);
      })
      .catch(err => console.error("Bot status error:", err));
  }, []);

  // Fetch Operators
  useEffect(() => {
    const q = collection(db, "operators");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const ops = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Operator[];
      setOperators(ops);
    });
    return () => unsubscribe();
  }, []);

  // Fetch all chats
  useEffect(() => {
    const q = query(collection(db, "chats"), orderBy("updatedAt", "desc"), limit(50));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const chatList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Chat[];
      setChats(chatList.filter(c => c.platform === "telegram"));
    });
    return () => unsubscribe();
  }, []);

  // Mark as read when opening chat
  useEffect(() => {
    if (activeChatId) {
      fetch(`/api/chats/${activeChatId}/read`, { method: "POST" });
    }
  }, [activeChatId]);

  // Fetch all leads
  useEffect(() => {
    const q = query(collection(db, "leads"), orderBy("updatedAt", "desc"), limit(100));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const leadList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Lead[];
      setLeads(leadList);
    });
    return () => unsubscribe();
  }, []);

  // Fetch messages for active chat
  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, "chats", activeChatId, "messages"),
      orderBy("timestamp", "asc"),
      limit(100)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Message[];
      setMessages(msgList);
    });
    return () => unsubscribe();
  }, [activeChatId]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || !activeChatId || isSending || !activeChat) return;

    setIsSending(true);
    const textToSend = inputText;
    setInputText("");

    try {
      const response = await fetch("/api/send-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          chatId: activeChatId, 
          text: textToSend,
          platform: activeChat.platform
        }),
      });

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Failed");
      }
    } catch (error: any) {
      console.error(error);
      alert(`Xabarni yuborib bo'lmadi: ${error.message}`);
    } finally {
      setIsSending(false);
    }
  };

  const updateLeadStatus = async (leadId: string, newStatus: Lead["status"]) => {
    try {
      await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    } catch (err) {
      console.error("Status update error:", err);
    }
  };

  const updateLeadInfo = async (leadId: string, data: Partial<Lead>) => {
    try {
      await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    } catch (err) {
      console.error("Info update error:", err);
    }
  };

  const deleteLead = async (leadId: string) => {
    try {
      const response = await fetch(`/api/leads/${leadId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("O'chirishda xatolik");
      setLeadToDelete(null);
    } catch (err) {
      console.error("Delete error:", err);
      alert("O'chirishda xatolik yuz berdi");
    }
  };

  if (loadingAuth) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-900">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-900 p-6">
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white p-10 rounded-[2.5rem] shadow-2xl max-w-sm w-full text-center">
          <div className="w-20 h-20 bg-indigo-500 rounded-2xl mx-auto mb-8 flex items-center justify-center shadow-2xl shadow-indigo-500/20">
            <Bot className="text-white w-10 h-10" />
          </div>
          <h1 className="text-3xl font-black text-slate-900 mb-2">CRM Tizimi</h1>
          <p className="text-slate-500 mb-10 text-sm leading-relaxed">Platformaga kirish uchun Google hisobingizdan foydalaning.</p>
          <button 
            onClick={handleGoogleLogin}
            className="w-full bg-slate-900 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-slate-800 transition-all shadow-xl shadow-slate-900/10 active:scale-95"
          >
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="G" />
            Google orqali kirish
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-900 overflow-hidden font-sans">
      {/* Onboarding Modal */}
      <AnimatePresence>
        {showOnboarding && (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="bg-white rounded-[2rem] p-10 max-w-md w-full shadow-2xl">
              <h2 className="text-2xl font-black mb-2">Xush kelibsiz!</h2>
              <p className="text-slate-500 mb-8 text-sm">Davom etishdan avval ma'lumotlaringizni to'ldiring.</p>
              
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">To'liq ismingiz</label>
                  <input value={onboardingForm.fullName} onChange={e => setOnboardingForm(f => ({...f, fullName: e.target.value}))} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Telefon raqam</label>
                  <input value={onboardingForm.phone} onChange={e => setOnboardingForm(f => ({...f, phone: e.target.value}))} placeholder="+998..." className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Tug'ilgan kuningiz</label>
                  <input type="date" value={onboardingForm.dob} onChange={e => setOnboardingForm(f => ({...f, dob: e.target.value}))} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Lavozim</label>
                  <select 
                    value={onboardingForm.role} 
                    onChange={e => setOnboardingForm(f => ({...f, role: e.target.value}))} 
                    className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100 appearance-none"
                  >
                    <option value="">Tanlang...</option>
                    {isAdminEmail && <option value="admin">Administrator</option>}
                    <option value="operator">Operator</option>
                    <option value="manager">Manager</option>
                  </select>
                </div>
              </div>

              <button 
                 disabled={!onboardingForm.role || !onboardingForm.fullName}
                onClick={handleOnboardingSubmit}
                className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-bold mt-10 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-600/20 active:scale-95 disabled:opacity-50"
              >
                Saqlash va Boshlash
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showProfileModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="bg-white rounded-[2rem] p-10 max-w-md w-full shadow-2xl relative">
              <button 
                onClick={() => setShowProfileModal(false)}
                className="absolute right-8 top-8 p-2 hover:bg-slate-100 rounded-full transition-colors"
              >
                <XCircle className="w-5 h-5 text-slate-400" />
              </button>
              <h2 className="text-2xl font-black mb-1">Mening Profilim</h2>
              <p className="text-slate-500 mb-8 text-sm">Shaxsiy ma'lumotlaringizni tahrirlang.</p>
              
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">To'liq ism</label>
                  <input value={userProfile?.fullName || ""} onChange={e => setUserProfile(p => p ? ({...p, fullName: e.target.value}) : null)} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Telefon</label>
                  <input value={userProfile?.phone || ""} onChange={e => setUserProfile(p => p ? ({...p, phone: e.target.value}) : null)} className="w-full bg-slate-50 border-none rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 mb-1 block ml-1">Lavozim</label>
                  <div className="bg-slate-100 rounded-xl px-4 py-3.5 text-sm font-bold text-slate-500 uppercase tracking-widest">{userProfile?.role}</div>
                </div>
              </div>

              <button 
                onClick={async () => {
                  if(!user || !userProfile) return;
                  await setDoc(doc(db, "users", user.uid), userProfile);
                  setShowProfileModal(false);
                }}
                className="w-full bg-slate-900 text-white py-4 rounded-2xl font-bold mt-8 hover:bg-black transition-all active:scale-95"
              >
                O'zgarishlarni saqlash
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Deletion Confirmation Modal */}
      <AnimatePresence>
        {leadToDelete && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-[2rem] p-8 max-w-sm w-full shadow-2xl text-center">
              <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <Trash2 className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-xl font-black mb-2">Ishonchingiz komilmi?</h3>
              <p className="text-slate-500 text-sm mb-8">Ushbu lead butunlay o'chirib tashlanadi va buni qaytarib bo'lmaydi.</p>
              <div className="flex gap-3">
                <button onClick={() => setLeadToDelete(null)} className="flex-1 py-3 text-sm font-bold text-slate-400 hover:bg-slate-50 rounded-xl transition-all">Bekor qilish</button>
                <button onClick={() => deleteLead(leadToDelete)} className="flex-1 py-3 bg-red-500 text-white text-sm font-bold rounded-xl hover:bg-red-600 transition-all shadow-lg shadow-red-200">Ha, o'chirish</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <nav className="w-20 lg:w-64 bg-slate-900 flex flex-col shrink-0">
        <div className="p-6 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-500 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Bot className="text-white w-6 h-6" />
            </div>
            <span className="hidden lg:block text-white font-bold text-lg tracking-tight uppercase">Sales CRM</span>
          </div>
        </div>

        <div className="flex-1 px-3 space-y-1">
          <NavItem 
            active={activeView === 'dashboard'} 
            onClick={() => setActiveView('dashboard')}
            icon={<LayoutDashboard className="w-5 h-5" />}
            label="Asosiy"
          />
          <NavItem 
            active={activeView === 'chats'} 
            onClick={() => setActiveView('chats')}
            icon={<MessageCircle className="w-5 h-5" />}
            label="Chatlar"
            badge={chats.reduce((acc, c) => acc + (c.unreadCount || 0), 0) || undefined}
          />
          <NavItem 
            active={activeView === 'leads'} 
            onClick={() => setActiveView('leads')}
            icon={<Users className="w-5 h-5" />}
            label="Leadlar"
            badge={leads.length > 0 ? leads.length : undefined}
          />
          <NavItem 
            active={activeView === 'staff'} 
            onClick={() => setActiveView('staff')}
            icon={<ShieldCheck className="w-5 h-5" />}
            label="Xodimlar"
          />
        </div>

        <div className="p-4 border-t border-slate-800">
          <div className="flex flex-col gap-2">
             <div className="flex items-center gap-2">
               <div onClick={() => setShowProfileModal(true)} className="flex-1 flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800/50 transition-all cursor-pointer group border border-transparent hover:border-slate-700">
                  <UserCheck className="w-4 h-4 text-slate-500 group-hover:text-white" />
                  <span className="hidden lg:block text-[10px] font-bold text-slate-500 group-hover:text-white uppercase tracking-widest truncate">{userProfile?.fullName.split(' ')[0] || "Profil"}</span>
               </div>
               <div onClick={() => signOut(auth)} className="p-2.5 rounded-xl hover:bg-red-500/10 transition-all cursor-pointer group" title="Chiqish">
                  <LogOut className="w-4 h-4 text-red-500/40 group-hover:text-red-500" />
               </div>
             </div>

            <div className="flex items-center gap-2 mt-1 px-3 opacity-30">
              <div className={`w-1 h-1 rounded-full ${botStatus?.username ? "bg-emerald-500" : "bg-slate-500"}`}></div>
              <span className="hidden lg:block text-[8px] text-slate-400 font-bold uppercase truncate tracking-tight">TG Bot: {botStatus?.username || "OFF"}</span>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col overflow-hidden bg-slate-50 relative">
        <AnimatePresence mode="wait">
          {activeView === 'dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="p-8 h-full overflow-y-auto"
            >
              <header className="mb-10">
                <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Xayrli kun!</h1>
                <p className="text-slate-500 mt-1">Bugungi sotuvlar va leadlar ko'rsatkichi.</p>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
                <StatsCard title="Barcha Leadlar" value={leads.length} color="bg-indigo-500" />
                <StatsCard title="Yangi" value={leads.filter(l => l.status === 'new').length} color="bg-blue-500" />
                <StatsCard title="Suhbatda" value={leads.filter(l => ['contacted', 'negotiating'].includes(l.status)).length} color="bg-orange-500" />
                <StatsCard title="Yopilgan" value={leads.filter(l => l.status === 'won').length} color="bg-emerald-500" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                  <h3 className="font-bold text-lg mb-4">Oxirgi Leadlar</h3>
                  <div className="space-y-4">
                    {leads.slice(0, 5).map(lead => (
                      <div key={lead.id} className="flex items-center justify-between p-3 hover:bg-slate-50 rounded-xl transition-colors border border-transparent hover:border-slate-100">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${statusLabels[lead.status].bg} ${statusLabels[lead.status].color}`}>
                            {lead.fullName?.[0] || lead.fullName?.charAt(0) || 'L'}
                          </div>
                          <div>
                            <p className="font-bold text-sm">{lead.fullName}</p>
                            <p className="text-[10px] text-slate-400">Mas'ul: {lead.operatorName || "Tayinlanmagan"}</p>
                          </div>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${statusLabels[lead.status].bg} ${statusLabels[lead.status].color}`}>
                          {statusLabels[lead.status].label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                  <h3 className="font-bold text-lg mb-4">Operatorlar Reytingi</h3>
                  <div className="space-y-4">
                    {operators.sort((a,b) => b.wonLeads - a.wonLeads).map(op => (
                      <div key={op.id} className="flex items-center justify-between p-3 border-b border-slate-50 last:border-none">
                        <div>
                          <p className="font-bold text-sm text-slate-700">{op.name}</p>
                          <p className="text-[10px] text-slate-400">Faol: {op.activeLeads}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-black text-emerald-500">{op.wonLeads}</p>
                          <p className="text-[10px] text-slate-400 uppercase font-bold">Yopilgan</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeView === 'chats' && (
            <motion.div 
               key="chats"
               initial={{ opacity: 0 }}
               animate={{ opacity: 1 }}
               className="flex h-full"
            >
              <aside className="w-80 border-r border-slate-200 flex flex-col bg-white">
                <div className="p-4 border-b border-slate-100">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                    <input type="text" placeholder="Qidirish..." className="w-full bg-slate-100 border-none rounded-xl py-2 pl-10 pr-4 text-sm focus:ring-2 focus:ring-indigo-100 outline-none" />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {chats.map(chat => (
                    <button
                      key={chat.id}
                      onClick={() => setActiveChatId(chat.id)}
                      className={`w-full p-4 flex flex-col transition-all border-b border-slate-50 hover:bg-slate-50 text-left ${activeChatId === chat.id ? 'bg-indigo-50/50' : ''}`}
                    >
                      <div className="flex justify-between items-start mb-1">
                        <div className="flex items-center gap-2 truncate pr-2">
                          <MessageCircle className="w-3 h-3 text-blue-500 shrink-0" />
                          <span className="font-bold text-sm text-slate-900 truncate">{chat.firstName} {chat.lastName}</span>
                          {(chat.unreadCount || 0) > 0 && (
                            <span className="w-4 h-4 bg-red-500 text-white text-[8px] flex items-center justify-center rounded-full font-black animate-pulse">
                              {chat.unreadCount}
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] text-slate-400 font-bold">{chat.updatedAt?.toDate().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate pl-5">{chat.lastMessage}</p>
                    </button>
                  ))}
                </div>
              </aside>

              <div className="flex-1 flex flex-col">
                {activeChat ? (
                  <>
                    <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 shrink-0">
                      <div className="flex items-center gap-3">
                         <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-bold text-indigo-400 border border-slate-200 relative">
                            {activeChat.firstName?.[0] || activeChat.firstName?.charAt(0) || '?'}
                            <div className="absolute -bottom-1 -right-1 bg-white p-0.5 rounded-full border border-slate-100">
                              {activeChat.platform === 'telegram' ? <MessageCircle className="w-3 h-3 text-blue-500" /> : <Instagram className="w-3 h-3 text-pink-500" />}
                            </div>
                         </div>
                         <div>
                            <h2 className="text-sm font-bold text-slate-800">{activeChat.firstName} {activeChat.lastName}</h2>
                            <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest">{activeChat.platform}</p>
                         </div>
                      </div>
                    </header>
                    <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50">
                    {messages.map((msg) => (
                          <div
                            key={msg.id}
                            className={`flex ${msg.sender === "admin" ? "justify-end" : "justify-start"}`}
                          >
                            <div className={`max-w-[75%] px-4 py-3 rounded-[1.25rem] text-sm leading-relaxed shadow-sm transition-all ${msg.sender === "admin" ? "bg-slate-900 text-white rounded-tr-none" : "bg-white text-slate-800 border border-slate-100 rounded-tl-none"}`}>
                              <p className="whitespace-pre-wrap">{msg.text}</p>
                              <div className={`text-[9px] mt-1.5 opacity-40 font-bold ${msg.sender === "admin" ? "text-right" : "text-left"}`}>
                                {msg.timestamp?.toDate().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                              </div>
                            </div>
                          </div>
                   ))}
                      <div ref={messagesEndRef} />
                    </div>
                    <div className="p-4 bg-white border-t border-slate-200">
                       <form onSubmit={handleSendMessage} className="flex gap-2 max-w-4xl mx-auto">
                        <input
                          type="text"
                          value={inputText}
                          onChange={(e) => setInputText(e.target.value)}
                          placeholder="Habar yozing..."
                          className="flex-1 bg-slate-100 border-none rounded-xl text-sm px-4 focus:ring-2 focus:ring-indigo-100 outline-none"
                        />
                        <button disabled={!inputText.trim() || isSending} className="bg-indigo-600 text-white p-3 rounded-xl hover:bg-indigo-700 transition-all disabled:opacity-50">
                          <Send className="w-4 h-4" />
                        </button>
                      </form>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-slate-300">
                    <MessageCircle className="w-16 h-16 opacity-10 mb-4" />
                    <p className="text-sm font-bold uppercase tracking-widest">Suhbatni boshlash uchun chatni tanlang</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeView === 'leads' && (
            <motion.div 
               key="leads"
               initial={{ opacity: 0 }}
               animate={{ opacity: 1 }}
               className="p-8 h-full overflow-y-auto"
            >
              <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                  <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Sales Lead Management</h1>
                  <p className="text-slate-500 mt-1">Barcha mijozlar va statuslar nazorati.</p>
                  <div className="mt-4 p-4 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-start gap-4 max-w-2xl">
                    <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shrink-0 shadow-lg shadow-indigo-200">
                       <Zap className="text-white w-5 h-5" />
                    </div>
                    <div className="overflow-hidden flex-1">
                      <p className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-1">Make.com Webhook URL:</p>
                      <code className="text-[11px] font-mono text-indigo-900 bg-white/50 px-2 py-1 rounded border border-indigo-100 block truncate select-all">{window.location.origin}/api/leads</code>
                      <p className="text-[9px] text-indigo-400 mt-1.5 font-medium leading-relaxed italic">Yuborilayotgan JSON da "fullName" va "phone" maydonlari bo'lishi kerak. Facebook Ads dan kelayotgan "first_name" va "phone_number" larni ham automatic taniyman.</p>
                    </div>
                    <div className="flex gap-2">
                    <button 
                      onClick={async () => {
                        const res = await fetch('/api/webhook-logs');
                        const data = await res.json();
                        if (data.length === 0) {
                          alert("Hali birorta ham webhook kelmagan. Eslatma: Dev URL faqat siz login qilgan brauzerda ishlaydi.");
                        } else {
                          console.log("LOGS:", data);
                          alert("Oxirgi loglarni Console (F12) da ko'rishingiz mumkin.");
                        }
                      }}
                      className="px-4 py-2 bg-indigo-600/10 text-indigo-600 rounded-xl text-[10px] font-black uppercase hover:bg-indigo-600/20 transition-all border border-indigo-200"
                    >
                      Loglar
                    </button>
                    <button 
                      onClick={async () => {
                        const testData = {
                          fullName: "Test Mijoz (Brauzerdan)",
                          phone: "+998991234567",
                          address: "Toshkent",
                          direction: "Dasturlash",
                          source: "Local Test"
                        };
                        try {
                          const res = await fetch('/api/leads', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(testData)
                          });
                          if (res.ok) alert("Muvaffaqiyatli! Lead qo'shildi. Agar bu ishlamasa serverda xato bor. Agar bu ishlab Make ishlamasa - demak URL yopiq.");
                          else alert("Xato: " + res.status);
                        } catch (e) {
                          alert("Aloqa xatosi");
                        }
                      }}
                      className="px-4 py-2 bg-green-600/10 text-green-600 rounded-xl text-[10px] font-black uppercase hover:bg-green-600/20 transition-all border border-green-200"
                    >
                      Test (Local)
                    </button>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={() => setShowAddLead(true)} className="bg-indigo-600 text-white px-6 py-2 rounded-xl text-xs font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200">
                    + Yangi Lead Qo'shish
                  </button>
                </div>
              </header>

              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/50 text-[10px] uppercase font-black tracking-widest text-slate-400 border-b border-slate-100">
                      <th className="px-6 py-4">Lead Ismi</th>
                      <th className="px-6 py-4">Tug'ilgan vaqti</th>
                      <th className="px-6 py-4">Kontakt</th>
                      <th className="px-6 py-4">Yo'nalish</th>
                      <th className="px-6 py-4">Mas'ul Operator</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {leads.map(lead => (
                      <tr key={lead.id} className="hover:bg-slate-50/50 transition-colors group">
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs ${statusLabels[lead.status].bg} ${statusLabels[lead.status].color}`}>
                              {lead.fullName?.[0] || 'L'}
                            </div>
                            <div>
                               <p className="font-bold text-sm text-slate-700">{lead.fullName}</p>
                               <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${
                                    lead.platform === 'facebook' || lead.platform === 'facebook_form' ? 'bg-blue-100 text-blue-600' :
                                    lead.platform === 'telegram' ? 'bg-sky-100 text-sky-600' :
                                    'bg-slate-100 text-slate-500'
                                  }`}>
                                    {lead.platform === 'facebook' || lead.platform === 'facebook_form' ? 'ADS' : 
                                     lead.platform === 'telegram' ? 'TG' : 
                                     lead.platform === 'manual' ? 'MANU' : 'WEB'}
                                  </span>
                                  <p className="text-[10px] text-slate-400 truncate max-w-[100px]">{lead.source || "Manual"}</p>
                               </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                           <input 
                             type="text" 
                             defaultValue={lead.dob || ""}
                             onBlur={(e) => updateLeadInfo(lead.id, { dob: e.target.value })}
                             placeholder="Aniqlanmagan"
                             className="bg-transparent border-none text-xs text-slate-600 focus:ring-0 outline-none w-full"
                           />
                        </td>
                        <td className="px-6 py-5">
                          <div className="space-y-1 text-xs text-slate-600">
                            <div className="flex items-center gap-2"><Phone className="w-3 h-3 opacity-40 text-indigo-500" /> {lead.phone}</div>
                            <div className="text-[10px] text-slate-400 pl-5">{lead.address || "Manzil yo'q"}</div>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                           <span className="text-xs font-medium text-slate-600 px-2 py-1 bg-slate-100 rounded-md">
                             {lead.direction || "Yo'nalishsiz"}
                           </span>
                        </td>
                        <td className="px-6 py-5">
                          <select 
                            value={lead.operatorId || ""}
                            onChange={(e) => {
                               const op = operators.find(o => o.id === e.target.value);
                               updateLeadInfo(lead.id, { 
                                 operatorId: e.target.value, 
                                 operatorName: op?.name || "Tayinlanmagan" 
                               });
                            }}
                            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium focus:ring-4 focus:ring-indigo-100 outline-none w-full max-w-[150px] transition-all cursor-pointer appearance-none shadow-sm"
                          >
                            <option value="">Tayinlanmagan</option>
                            {operators.map(op => (
                              <option key={op.id} value={op.id}>{op.name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-6 py-5">
                          <select 
                            value={lead.status}
                            onChange={(e) => updateLeadStatus(lead.id, e.target.value as Lead["status"])}
                            className={`text-[10px] font-black uppercase rounded-xl px-4 py-2 bg-white border-2 border-slate-200 focus:ring-4 focus:ring-indigo-100 outline-none cursor-pointer transition-all shadow-sm ${statusLabels[lead.status].color}`}
                          >
                             {Object.entries(statusLabels).map(([val, info]) => (
                               <option key={val} value={val}>{info.label}</option>
                             ))}
                          </select>
                        </td>
                        <td className="px-6 py-5 text-right relative">
                           <div className="relative group/dropdown inline-block">
                             <button className="p-2 hover:bg-slate-100 rounded-lg text-slate-400 transition-all">
                                <MoreVertical className="w-4 h-4" />
                             </button>
                             <div className="invisible opacity-0 group-hover/dropdown:visible group-hover/dropdown:opacity-100 absolute right-0 top-10 bg-white border border-slate-100 shadow-2xl rounded-2xl p-2 z-[60] min-w-[140px] transition-all duration-200 translate-y-1 group-hover/dropdown:translate-y-0">
                               <button 
                                 onClick={() => setEditingLead(lead)}
                                 className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 rounded-xl transition-all flex items-center gap-2"
                               >
                                 <Users className="w-3.5 h-3.5" />
                                 Tahrirlash
                               </button>
                               <button 
                                 onClick={() => setLeadToDelete(lead.id)}
                                 className="w-full text-left px-4 py-2.5 text-xs font-bold text-red-500 hover:bg-red-50 rounded-xl transition-all flex items-center gap-2"
                               >
                                 <Trash2 className="w-3.5 h-3.5" />
                                 O'chirish
                               </button>
                             </div>
                           </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Edit/Add Lead Modal */}
              <AnimatePresence>
                {(showAddLead || editingLead) && (
                  <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <motion.div 
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.9, opacity: 0 }}
                      className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-md p-10"
                    >
                      <h2 className="text-2xl font-black mb-8">{editingLead ? "Leadni Tahrirlash" : "Yangi Lead Qo'shish"}</h2>
                      <div className="space-y-4">
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Ism Sharif</label>
                          <input 
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                            placeholder="Ism..."
                            value={editingLead ? editingLead.fullName : newLead.fullName}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, fullName: e.target.value});
                              else setNewLead({...newLead, fullName: e.target.value});
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Telefon</label>
                          <input 
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                            placeholder="+998..."
                            value={editingLead ? editingLead.phone : newLead.phone}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, phone: e.target.value});
                              else setNewLead({...newLead, phone: e.target.value});
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Manzil</label>
                          <input 
                            className="w-full bg-slate-50 border border-slate-100 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                            placeholder="Manzil..."
                            value={editingLead ? editingLead.address : newLead.address}
                            onChange={e => {
                              if(editingLead) setEditingLead({...editingLead, address: e.target.value});
                              else setNewLead({...newLead, address: e.target.value});
                            }}
                          />
                        </div>
                      </div>
                      <div className="flex gap-4 mt-10">
                        <button onClick={() => { setShowAddLead(false); setEditingLead(null); }} className="flex-1 py-4 text-sm font-bold text-slate-400 hover:bg-slate-50 rounded-2xl transition-all font-black uppercase tracking-widest">Bekor qilish</button>
                        <button 
                          onClick={async () => {
                            if(editingLead) {
                              await updateLeadInfo(editingLead.id, editingLead);
                              setEditingLead(null);
                            } else {
                              if(!newLead.fullName) return;
                              const op = operators.find(o => o.id === newLead.operatorId);
                              await fetch('/api/leads', {
                                 method: 'POST',
                                 headers: {'Content-Type': 'application/json'},
                                 body: JSON.stringify({...newLead, operatorName: op?.name || "Tayinlanmagan"})
                              });
                              setShowAddLead(false);
                              setNewLead({ fullName: "", phone: "", address: "", dob: "", direction: "", operatorId: "" });
                            }
                          }}
                          className="flex-1 py-4 bg-slate-900 text-white text-[10px] font-black uppercase tracking-[0.2em] rounded-2xl hover:bg-black transition-all shadow-xl shadow-slate-900/10 active:scale-95"
                        >
                          Saqlash
                        </button>
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {activeView === 'staff' && (
            <motion.div 
               key="staff"
               initial={{ opacity: 0 }}
               animate={{ opacity: 1 }}
               className="p-8 h-full overflow-y-auto"
            >
              <header className="mb-10">
                <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Jamoa Ro'yxati</h1>
                <p className="text-slate-500 mt-1">CRM tizimidagi barcha faol operatorlar va mutaxassislar.</p>
              </header>

              <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
                <table className="w-full text-left">
                   <thead>
                    <tr className="bg-slate-50/50 text-[10px] uppercase font-black tracking-widest text-slate-400 border-b border-slate-100">
                       <th className="px-8 py-5">Xodim</th>
                       <th className="px-8 py-5">Kontakt</th>
                       <th className="px-8 py-5">Lavozim</th>
                       <th className="px-8 py-5 text-center">Faol Leadlar</th>
                       <th className="px-8 py-5 text-center">Yutilgan</th>
                       <th className="px-8 py-5 text-right">Status</th>
                    </tr>
                   </thead>
                   <tbody className="divide-y divide-slate-50 text-sm">
                    {operators.map(op => (
                      <tr key={op.id} className="hover:bg-slate-50/30 transition-all">
                        <td className="px-8 py-5">
                          <div className="flex items-center gap-4">
                             <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-500 font-black">
                                {op.name[0]}
                             </div>
                             <div>
                                <p className="font-bold text-slate-800">{op.name}</p>
                                <p className="text-[10px] text-slate-400">{op.dob || "Sanasi yo'q"}</p>
                             </div>
                          </div>
                        </td>
                        <td className="px-8 py-5">
                           <div className="space-y-1">
                              <p className="text-xs font-medium text-slate-600">{op.phone || "---"}</p>
                              <p className="text-[10px] text-slate-400 italic truncate max-w-[150px]">{op.address || "Manzil kiritilmagan"}</p>
                           </div>
                        </td>
                        <td className="px-8 py-5">
                           <span className="px-3 py-1 bg-slate-100 rounded-lg text-[9px] font-black uppercase text-slate-500 tracking-tighter">
                             {op.role || "Operator"}
                           </span>
                        </td>
                        <td className="px-8 py-5 text-center font-bold text-slate-600 font-mono">{op.activeLeads}</td>
                        <td className="px-8 py-5 text-center font-bold text-emerald-500 font-mono">{op.wonLeads}</td>
                        <td className="px-8 py-5 text-right">
                           <div className="flex items-center justify-end gap-1.5 text-xs text-emerald-500 font-bold">
                             <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></div>
                             Active
                           </div>
                        </td>
                      </tr>
                    ))}
                   </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

function NavItem({ active, onClick, icon, label, badge }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; badge?: number }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl transition-all relative group ${active ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' : 'text-slate-400 hover:bg-slate-800/50'}`}
    >
      <div className={active ? 'text-white' : 'group-hover:text-slate-200 transition-colors'}>{icon}</div>
      <span className="hidden lg:block text-sm font-bold tracking-wide">{label}</span>
      {badge !== undefined && (
        <span className={`absolute right-4 px-1.5 py-0.5 rounded-lg text-[9px] font-black ${active ? 'bg-white text-indigo-600' : 'bg-slate-800 text-slate-400'}`}>
          {badge}
        </span>
      )}
      {active && <div className="absolute left-0 w-1 h-6 bg-indigo-300 rounded-r-full"></div>}
    </button>
  );
}

function StatsCard({ title, value, color }: { title: string; value: number; color: string }) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 overflow-hidden relative group hover:shadow-md transition-shadow">
      <div className="relative z-10">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">{title}</p>
        <p className="text-3xl font-black text-slate-900">{value}</p>
      </div>
      <div className={`absolute top-0 right-0 w-1.5 h-full ${color}`}></div>
    </div>
  );
}

