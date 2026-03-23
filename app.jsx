import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore, 
  collection, 
  addDoc, 
  onSnapshot, 
  doc, 
  updateDoc, 
  query, 
  orderBy, 
  serverTimestamp 
} from 'firebase/firestore';
import { 
  getAuth, 
  signInAnonymously, 
  signInWithCustomToken, 
  onAuthStateChanged 
} from 'firebase/auth';
import { 
  ClipboardCheck, 
  LayoutDashboard, 
  PlusCircle, 
  CheckCircle2, 
  ExternalLink, 
  ChevronRight, 
  ChevronLeft, 
  Search, 
  Filter, 
  Download,
  Info,
  Calendar,
  Clock,
  MapPin,
  Monitor,
  Mic2,
  Armchair,
  FileText,
  User,
  AlertCircle,
  Menu,
  X,
  LogOut
} from 'lucide-react';

// --- Configuration & Initialization ---
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'furniture-av-request';

const DEPARTMENTS = ["Admin & Ops", "HR", "Finance", "Programmes", "Others"];
const SITES = ["HQ", "Centre A", "Centre B", "Others"];
const LAYOUT_TYPES = ["Boardroom", "Classroom", "Cluster", "Theatre", "U-Shape", "Custom"];
const MIC_TYPES = ["Handheld", "Lapel", "Table/Boundary"];
const STATUS_OPTIONS = ["New", "In Progress", "Completed", "Rejected"];

// --- Utility Functions ---
const generateRequestId = () => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const random = Math.floor(1000 + Math.random() * 9000);
  return `FR-${date}-${random}`;
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-SG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const exportToCSV = (data) => {
  const headers = [
    "Request ID", "Requester", "Email", "Event Title", "Date", "Start", "End", 
    "Site", "Layout", "Tables", "Chairs", "Mics", "Projector", "Status"
  ];
  const rows = data.map(r => [
    r.requestId, r.requesterName, r.requesterEmail, r.eventTitle, r.eventDate, 
    r.eventStartTime, r.eventEndTime, r.site || 'N/A', r.layoutType, 
    r.numTables, r.numChairs, r.micsCount, r.projector ? 'Yes' : 'No', r.status
  ]);
  
  const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", `Requests_Export_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

// --- Components ---

const FormInput = ({ label, error, helper, children, required }) => (
  <div className="mb-4">
    <label className="block text-sm font-semibold text-gray-700 mb-1">
      {label} {required && <span className="text-red-500">*</span>}
    </label>
    {children}
    {helper && <p className="mt-1 text-xs text-gray-500">{helper}</p>}
    {error && <p className="mt-1 text-xs text-red-500 flex items-center gap-1"><AlertCircle size={12}/> {error}</p>}
  </div>
);

export default function App() {
  const [user, setUser] = useState(null);
  const [view, setView] = useState('form'); // 'form', 'confirmation', 'admin'
  const [step, setStep] = useState(1);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false); // Simple toggle for demo
  
  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Form State
  const initialFormState = {
    requesterName: '',
    requesterEmail: '',
    department: '',
    eventTitle: '',
    eventPurpose: '',
    eventDate: '',
    eventStartTime: '',
    eventEndTime: '',
    setupStartTime: '',
    teardownEndTime: '',
    site: '',
    building: '',
    floor: '',
    room: '',
    layoutType: '',
    customLayoutDescription: '',
    numTables: 0,
    numChairs: 0,
    furnitureNotes: '',
    micsCount: 0,
    micTypes: [],
    projector: false,
    screensCount: 0,
    speakers: false,
    clicker: false,
    videoConferencing: false,
    avNotes: '',
  };
  const [formData, setFormData] = useState(initialFormState);
  const [errors, setErrors] = useState({});

  // --- Firebase Auth ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("Auth error:", err);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // --- Firestore Sync ---
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'requests'),
      orderBy('createdAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setRequests(data);
    }, (err) => console.error("Firestore error:", err));
    return () => unsubscribe();
  }, [user]);

  // --- Handlers ---
  const validateStep = (currentStep) => {
    const newErrors = {};
    if (currentStep === 1) {
      if (!formData.requesterName) newErrors.requesterName = "Name is required";
      if (!formData.requesterEmail) newErrors.requesterEmail = "Email is required";
      else if (!/\S+@\S+\.\S+/.test(formData.requesterEmail)) newErrors.requesterEmail = "Invalid email format";
    }
    if (currentStep === 2) {
      if (!formData.eventTitle) newErrors.eventTitle = "Title is required";
      if (!formData.eventDate) newErrors.eventDate = "Date is required";
      else if (new Date(formData.eventDate) < new Date().setHours(0,0,0,0)) newErrors.eventDate = "Date must be today or in the future";
      if (!formData.eventStartTime) newErrors.eventStartTime = "Start time required";
      if (!formData.eventEndTime) newErrors.eventEndTime = "End time required";
      else if (formData.eventStartTime >= formData.eventEndTime) newErrors.eventEndTime = "End time must be after start time";
    }
    if (currentStep === 4) {
      if (formData.numTables < 0 || formData.numTables > 50) newErrors.numTables = "Max 50 tables";
      if (formData.numChairs < 0 || formData.numChairs > 200) newErrors.numChairs = "Max 200 chairs";
      if (formData.layoutType === 'Custom' && !formData.customLayoutDescription) newErrors.customLayoutDescription = "Please describe the custom layout";
    }
    if (currentStep === 5) {
      if (formData.micsCount > 0 && formData.micTypes.length === 0) newErrors.micTypes = "Please select mic type(s)";
      if (formData.micsCount < 0 || formData.micsCount > 10) newErrors.micsCount = "Max 10 mics";
      if (formData.screensCount < 0 || formData.screensCount > 5) newErrors.screensCount = "Max 5 screens";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const nextStep = () => {
    if (validateStep(step)) setStep(prev => prev + 1);
  };

  const prevStep = () => setStep(prev => prev - 1);

  const handleSubmit = async () => {
    if (!validateStep(step)) return;
    setSubmitting(true);
    const requestId = generateRequestId();
    const submission = {
      ...formData,
      requestId,
      status: 'New',
      internalNotes: '',
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      lastUpdatedAt: serverTimestamp(),
    };

    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'requests'), submission);
      setLastSubmitted(submission);
      setView('confirmation');
      setFormData(initialFormState);
      setStep(1);
    } catch (err) {
      console.error("Submission error:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const updateRequestStatus = async (id, newStatus, notes) => {
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'requests', id);
    await updateDoc(docRef, { 
      status: newStatus, 
      internalNotes: notes || '',
      lastUpdatedAt: serverTimestamp() 
    });
  };

  // --- Filtered Data for Admin ---
  const filteredRequests = useMemo(() => {
    return requests.filter(req => {
      const matchesSearch = 
        req.eventTitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
        req.requestId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        req.requesterEmail.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = statusFilter === 'All' || req.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [requests, searchQuery, statusFilter]);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans">
      {/* Navigation Header */}
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-2 cursor-pointer" onClick={() => {setView('form'); setStep(1);}}>
              <div className="bg-indigo-600 p-2 rounded-lg text-white">
                <ClipboardCheck size={24} />
              </div>
              <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-violet-600">
                Furniture & AV Request
              </h1>
            </div>
            
            <div className="flex items-center gap-4">
              <button 
                onClick={() => setIsAdmin(!isAdmin)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${isAdmin ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'}`}
              >
                {isAdmin ? 'Admin Mode' : 'Requester Mode'}
              </button>
              {isAdmin && (
                <button 
                  onClick={() => setView(view === 'admin' ? 'form' : 'admin')}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-100 transition-colors"
                >
                  {view === 'admin' ? <PlusCircle size={18}/> : <LayoutDashboard size={18}/>}
                  {view === 'admin' ? 'New Request' : 'Dashboard'}
                </button>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8">
        {view === 'form' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
            {/* Progress Bar */}
            <div className="bg-gray-50 border-b border-gray-200 p-4">
              <div className="flex justify-between items-center max-w-2xl mx-auto mb-2">
                {[1, 2, 3, 4, 5, 6].map(s => (
                  <div key={s} className={`flex items-center ${s < 6 ? 'flex-1' : ''}`}>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${step >= s ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-500'}`}>
                      {s}
                    </div>
                    {s < 6 && <div className={`h-1 flex-1 mx-2 rounded ${step > s ? 'bg-indigo-600' : 'bg-gray-200'}`}></div>}
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-[10px] uppercase tracking-wider font-bold text-gray-400 max-w-2xl mx-auto px-1">
                <span>Requester</span>
                <span>Event</span>
                <span>Location</span>
                <span>Layout</span>
                <span>AV</span>
                <span>Review</span>
              </div>
            </div>

            <div className="p-6 sm:p-10">
              {/* Step 1: Requester Info */}
              {step === 1 && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-6">
                    <User className="text-indigo-600" />
                    <h2 className="text-2xl font-bold">Requester Information</h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormInput label="Full Name" required error={errors.requesterName}>
                      <input 
                        type="text" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.requesterName}
                        onChange={e => setFormData({...formData, requesterName: e.target.value})}
                        placeholder="John Doe"
                      />
                    </FormInput>
                    <FormInput label="Email Address" required error={errors.requesterEmail}>
                      <input 
                        type="email" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.requesterEmail}
                        onChange={e => setFormData({...formData, requesterEmail: e.target.value})}
                        placeholder="john.doe@company.com"
                      />
                    </FormInput>
                    <FormInput label="Department">
                      <select 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                        value={formData.department}
                        onChange={e => setFormData({...formData, department: e.target.value})}
                      >
                        <option value="">Select Department</option>
                        {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </FormInput>
                  </div>
                </div>
              )}

              {/* Step 2: Event Details */}
              {step === 2 && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-6">
                    <Calendar className="text-indigo-600" />
                    <h2 className="text-2xl font-bold">Event Details</h2>
                  </div>
                  <FormInput label="Event Title" required error={errors.eventTitle}>
                    <input 
                      type="text" 
                      className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                      value={formData.eventTitle}
                      onChange={e => setFormData({...formData, eventTitle: e.target.value})}
                      placeholder="e.g. Annual General Meeting"
                    />
                  </FormInput>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormInput label="Event Date" required error={errors.eventDate}>
                      <input 
                        type="date" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.eventDate}
                        onChange={e => setFormData({...formData, eventDate: e.target.value})}
                      />
                    </FormInput>
                    <FormInput label="Start Time" required error={errors.eventStartTime}>
                      <input 
                        type="time" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.eventStartTime}
                        onChange={e => setFormData({...formData, eventStartTime: e.target.value})}
                      />
                    </FormInput>
                    <FormInput label="End Time" required error={errors.eventEndTime}>
                      <input 
                        type="time" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.eventEndTime}
                        onChange={e => setFormData({...formData, eventEndTime: e.target.value})}
                      />
                    </FormInput>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormInput label="Setup Start Time" helper="When should furniture be ready?">
                      <input 
                        type="time" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.setupStartTime}
                        onChange={e => setFormData({...formData, setupStartTime: e.target.value})}
                      />
                    </FormInput>
                    <FormInput label="Teardown End Time" helper="When will the room be vacated?">
                      <input 
                        type="time" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.teardownEndTime}
                        onChange={e => setFormData({...formData, teardownEndTime: e.target.value})}
                      />
                    </FormInput>
                  </div>
                </div>
              )}

              {/* Step 3: Location */}
              {step === 3 && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-6">
                    <MapPin className="text-indigo-600" />
                    <h2 className="text-2xl font-bold">Location Details</h2>
                  </div>
                  <p className="text-sm text-gray-500 mb-6 italic">Optional: Fill this in if you already have a room in mind.</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormInput label="Site">
                      <select 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                        value={formData.site}
                        onChange={e => setFormData({...formData, site: e.target.value})}
                      >
                        <option value="">Select Site</option>
                        {SITES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </FormInput>
                    <FormInput label="Building">
                      <input 
                        type="text" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.building}
                        onChange={e => setFormData({...formData, building: e.target.value})}
                        placeholder="e.g. Block 4"
                      />
                    </FormInput>
                    <FormInput label="Floor">
                      <input 
                        type="text" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.floor}
                        onChange={e => setFormData({...formData, floor: e.target.value})}
                        placeholder="e.g. Level 3"
                      />
                    </FormInput>
                    <FormInput label="Room Name / Number">
                      <input 
                        type="text" 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.room}
                        onChange={e => setFormData({...formData, room: e.target.value})}
                        placeholder="e.g. Meeting Room A"
                      />
                    </FormInput>
                  </div>
                </div>
              )}

              {/* Step 4: Layout & Furniture */}
              {step === 4 && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-6">
                    <Armchair className="text-indigo-600" />
                    <h2 className="text-2xl font-bold">Layout & Furniture</h2>
                  </div>
                  <FormInput label="Layout Type" required error={errors.layoutType}>
                    <select 
                      className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                      value={formData.layoutType}
                      onChange={e => setFormData({...formData, layoutType: e.target.value})}
                    >
                      <option value="">Select Layout</option>
                      {LAYOUT_TYPES.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </FormInput>

                  {formData.layoutType === 'Custom' && (
                    <FormInput label="Custom Layout Description" required error={errors.customLayoutDescription}>
                      <textarea 
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none min-h-[100px]"
                        value={formData.customLayoutDescription}
                        onChange={e => setFormData({...formData, customLayoutDescription: e.target.value})}
                        placeholder="Please describe how you want the room to be set up..."
                      />
                    </FormInput>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormInput label="Number of Tables" error={errors.numTables} helper="Max 50">
                      <input 
                        type="number" 
                        min="0" max="50"
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.numTables}
                        onChange={e => setFormData({...formData, numTables: parseInt(e.target.value) || 0})}
                      />
                    </FormInput>
                    <FormInput label="Number of Chairs" error={errors.numChairs} helper="Max 200">
                      <input 
                        type="number" 
                        min="0" max="200"
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                        value={formData.numChairs}
                        onChange={e => setFormData({...formData, numChairs: parseInt(e.target.value) || 0})}
                      />
                    </FormInput>
                  </div>

                  <FormInput label="Furniture Setup Notes" helper="Example: 10 tables, 20 chairs in Boardroom layout.">
                    <textarea 
                      className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none min-h-[100px]"
                      value={formData.furnitureNotes}
                      onChange={e => setFormData({...formData, furnitureNotes: e.target.value})}
                      placeholder="Add any additional instructions for the facilities team..."
                    />
                  </FormInput>
                </div>
              )}

              {/* Step 5: AV Requirements */}
              {step === 5 && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-6">
                    <Monitor className="text-indigo-600" />
                    <h2 className="text-2xl font-bold">AV Requirements</h2>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div>
                      <FormInput label="Microphones Count" error={errors.micsCount} helper="Max 10">
                        <input 
                          type="number" 
                          min="0" max="10"
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                          value={formData.micsCount}
                          onChange={e => setFormData({...formData, micsCount: parseInt(e.target.value) || 0})}
                        />
                      </FormInput>

                      {formData.micsCount > 0 && (
                        <FormInput label="Microphone Types" required error={errors.micTypes}>
                          <div className="space-y-2">
                            {MIC_TYPES.map(type => (
                              <label key={type} className="flex items-center gap-2 cursor-pointer group">
                                <input 
                                  type="checkbox"
                                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                                  checked={formData.micTypes.includes(type)}
                                  onChange={e => {
                                    const next = e.target.checked 
                                      ? [...formData.micTypes, type]
                                      : formData.micTypes.filter(t => t !== type);
                                    setFormData({...formData, micTypes: next});
                                  }}
                                />
                                <span className="text-sm text-gray-700 group-hover:text-indigo-600 transition-colors">{type}</span>
                              </label>
                            ))}
                          </div>
                        </FormInput>
                      )}

                      <FormInput label="Projector Screens" error={errors.screensCount} helper="Max 5">
                        <input 
                          type="number" 
                          min="0" max="5"
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                          value={formData.screensCount}
                          onChange={e => setFormData({...formData, screensCount: parseInt(e.target.value) || 0})}
                        />
                      </FormInput>
                    </div>

                    <div className="space-y-4 pt-6">
                      <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <span className="text-sm font-medium flex items-center gap-2">
                          <Monitor size={18} className="text-gray-400" /> Projector
                        </span>
                        <input 
                          type="checkbox" 
                          className="w-5 h-5 text-indigo-600"
                          checked={formData.projector}
                          onChange={e => setFormData({...formData, projector: e.target.checked})}
                        />
                      </label>
                      <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <span className="text-sm font-medium flex items-center gap-2">
                          <Mic2 size={18} className="text-gray-400" /> Speakers/Audio
                        </span>
                        <input 
                          type="checkbox" 
                          className="w-5 h-5 text-indigo-600"
                          checked={formData.speakers}
                          onChange={e => setFormData({...formData, speakers: e.target.checked})}
                        />
                      </label>
                      <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <span className="text-sm font-medium flex items-center gap-2">
                          <Info size={18} className="text-gray-400" /> Presentation Clicker
                        </span>
                        <input 
                          type="checkbox" 
                          className="w-5 h-5 text-indigo-600"
                          checked={formData.clicker}
                          onChange={e => setFormData({...formData, clicker: e.target.checked})}
                        />
                      </label>
                      <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <span className="text-sm font-medium flex items-center gap-2">
                          <Monitor size={18} className="text-gray-400" /> Video Conferencing
                        </span>
                        <input 
                          type="checkbox" 
                          className="w-5 h-5 text-indigo-600"
                          checked={formData.videoConferencing}
                          onChange={e => setFormData({...formData, videoConferencing: e.target.checked})}
                        />
                      </label>
                    </div>
                  </div>

                  <FormInput label="AV Additional Notes">
                    <textarea 
                      className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none min-h-[100px]"
                      value={formData.avNotes}
                      onChange={e => setFormData({...formData, avNotes: e.target.value})}
                      placeholder="e.g. Needs 2 handheld mics and 1 projector."
                    />
                  </FormInput>
                </div>
              )}

              {/* Step 6: Review */}
              {step === 6 && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-3 mb-6">
                    <CheckCircle2 className="text-indigo-600" />
                    <h2 className="text-2xl font-bold">Review Your Request</h2>
                  </div>
                  
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-indigo-50 p-6 rounded-xl border border-indigo-100">
                      <div>
                        <h3 className="text-xs uppercase tracking-widest font-bold text-indigo-400 mb-2">Requester</h3>
                        <p className="font-semibold">{formData.requesterName}</p>
                        <p className="text-sm text-gray-600">{formData.requesterEmail}</p>
                        <p className="text-sm text-gray-600">{formData.department}</p>
                      </div>
                      <div>
                        <h3 className="text-xs uppercase tracking-widest font-bold text-indigo-400 mb-2">Event</h3>
                        <p className="font-semibold">{formData.eventTitle}</p>
                        <p className="text-sm text-gray-600">{formatDate(formData.eventDate)}</p>
                        <p className="text-sm text-gray-600">{formData.eventStartTime} - {formData.eventEndTime}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div>
                        <h3 className="font-bold flex items-center gap-2 mb-3 border-b pb-2"><MapPin size={16}/> Location</h3>
                        <p className="text-sm"><span className="text-gray-500">Site:</span> {formData.site || 'TBC'}</p>
                        <p className="text-sm"><span className="text-gray-500">Room:</span> {formData.room || 'TBC'}</p>
                      </div>
                      <div>
                        <h3 className="font-bold flex items-center gap-2 mb-3 border-b pb-2"><Armchair size={16}/> Layout</h3>
                        <p className="text-sm"><span className="text-gray-500">Type:</span> {formData.layoutType}</p>
                        <p className="text-sm"><span className="text-gray-500">Qty:</span> {formData.numTables} Tables, {formData.numChairs} Chairs</p>
                      </div>
                      <div className="md:col-span-2">
                        <h3 className="font-bold flex items-center gap-2 mb-3 border-b pb-2"><Monitor size={16}/> AV Summary</h3>
                        <div className="flex flex-wrap gap-2">
                          {formData.micsCount > 0 && <span className="px-2 py-1 bg-gray-100 rounded text-xs">{formData.micsCount}x Mics ({formData.micTypes.join(', ')})</span>}
                          {formData.projector && <span className="px-2 py-1 bg-gray-100 rounded text-xs">Projector</span>}
                          {formData.screensCount > 0 && <span className="px-2 py-1 bg-gray-100 rounded text-xs">{formData.screensCount}x Screens</span>}
                          {formData.speakers && <span className="px-2 py-1 bg-gray-100 rounded text-xs">Speakers</span>}
                          {formData.clicker && <span className="px-2 py-1 bg-gray-100 rounded text-xs">Clicker</span>}
                          {formData.videoConferencing && <span className="px-2 py-1 bg-gray-100 rounded text-xs">VC Enabled</span>}
                          {!formData.projector && formData.micsCount === 0 && <span className="text-sm text-gray-400">No specific AV equipment requested</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="mt-10 pt-6 border-t border-gray-100 flex justify-between">
                <button 
                  onClick={prevStep}
                  disabled={step === 1 || submitting}
                  className={`flex items-center gap-2 px-6 py-2 rounded-xl font-medium transition-all ${step === 1 ? 'opacity-0 pointer-events-none' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  <ChevronLeft size={20}/> Previous
                </button>
                {step < 6 ? (
                  <button 
                    onClick={nextStep}
                    className="flex items-center gap-2 px-8 py-2 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 shadow-lg shadow-indigo-200 transition-all"
                  >
                    Next <ChevronRight size={20}/>
                  </button>
                ) : (
                  <button 
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="flex items-center gap-2 px-10 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-bold hover:opacity-90 shadow-lg shadow-indigo-200 transition-all disabled:opacity-50"
                  >
                    {submitting ? 'Submitting...' : 'Submit Furniture & AV Request'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {view === 'confirmation' && lastSubmitted && (
          <div className="max-w-2xl mx-auto animate-in zoom-in-95 duration-500">
            <div className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden text-center p-8 sm:p-12">
              <div className="inline-flex items-center justify-center w-20 h-20 bg-green-100 text-green-600 rounded-full mb-6">
                <CheckCircle2 size={48} />
              </div>
              <h2 className="text-3xl font-extrabold text-gray-900 mb-2">Request Submitted!</h2>
              <p className="text-gray-500 mb-8">
                Your request <span className="font-mono font-bold text-indigo-600">{lastSubmitted.requestId}</span> has been received. 
                A confirmation email has been sent to <span className="text-gray-800 font-medium">{lastSubmitted.requesterEmail}</span>.
              </p>

              <div className="bg-gray-50 rounded-2xl p-6 text-left mb-8 border border-gray-100">
                <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest mb-4">Summary</h3>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Event:</span>
                    <span className="font-semibold">{lastSubmitted.eventTitle}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Date/Time:</span>
                    <span className="font-semibold">{formatDate(lastSubmitted.eventDate)}, {lastSubmitted.eventStartTime}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Setup:</span>
                    <span className="font-semibold">{lastSubmitted.numTables} Tables, {lastSubmitted.numChairs} Chairs</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <a 
                  href="https://apsn.skedda.com/booking" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 px-6 py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                >
                  <ExternalLink size={20}/> Book Your Room
                </a>
                <button 
                  onClick={() => { setView('form'); setStep(1); setLastSubmitted(null); }}
                  className="flex items-center justify-center gap-2 px-6 py-4 bg-white border-2 border-gray-200 text-gray-700 font-bold rounded-2xl hover:border-gray-300 transition-all"
                >
                  <PlusCircle size={20}/> Create Another
                </button>
              </div>
            </div>
          </div>
        )}

        {view === 'admin' && (
          <div className="animate-in fade-in duration-500">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
              <div>
                <h2 className="text-3xl font-extrabold text-gray-900">Request Dashboard</h2>
                <p className="text-gray-500">Manage and track all facility setup requests.</p>
              </div>
              <button 
                onClick={() => exportToCSV(filteredRequests)}
                className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-xl text-sm font-semibold hover:bg-gray-50 transition-colors"
              >
                <Download size={18}/> Export CSV
              </button>
            </div>

            {/* Filters */}
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-200 mb-6 flex flex-wrap gap-4 items-center">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18}/>
                <input 
                  type="text"
                  placeholder="Search by Title, ID, or Email..."
                  className="w-full pl-10 pr-4 py-2 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <Filter size={18} className="text-gray-400"/>
                <select 
                  className="bg-gray-50 border-none rounded-xl py-2 px-4 text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                >
                  <option value="All">All Statuses</option>
                  {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-[11px] uppercase tracking-wider font-bold text-gray-500">
                      <th className="px-6 py-4">Request ID</th>
                      <th className="px-6 py-4">Event & Requester</th>
                      <th className="px-6 py-4">Date & Time</th>
                      <th className="px-6 py-4">Details</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredRequests.length > 0 ? filteredRequests.map(req => (
                      <tr key={req.id} className="hover:bg-gray-50/50 transition-colors group">
                        <td className="px-6 py-4">
                          <span className="font-mono text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded">
                            {req.requestId}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-semibold text-gray-900">{req.eventTitle}</div>
                          <div className="text-xs text-gray-500">{req.requesterName}</div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm font-medium">{formatDate(req.eventDate)}</div>
                          <div className="text-xs text-gray-500 flex items-center gap-1">
                            <Clock size={12}/> {req.eventStartTime} - {req.eventEndTime}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-xs text-gray-600">
                            {req.site || 'N/A'} • {req.layoutType}
                          </div>
                          <div className="text-[10px] text-gray-400">
                            {req.numTables}T / {req.numChairs}C / {req.micsCount}M
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <select 
                            value={req.status}
                            onChange={(e) => updateRequestStatus(req.id, e.target.value, req.internalNotes)}
                            className={`text-xs font-bold py-1 px-2 rounded-full border-none outline-none cursor-pointer ${
                              req.status === 'Completed' ? 'bg-green-100 text-green-700' :
                              req.status === 'In Progress' ? 'bg-blue-100 text-blue-700' :
                              req.status === 'Rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {STATUS_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                          </select>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button 
                            onClick={() => {
                              const note = prompt("Edit internal notes:", req.internalNotes);
                              if (note !== null) updateRequestStatus(req.id, req.status, note);
                            }}
                            className="p-2 text-gray-400 hover:text-indigo-600 transition-colors"
                            title="Edit Notes"
                          >
                            <FileText size={18}/>
                          </button>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan="6" className="px-6 py-20 text-center text-gray-500">
                          <div className="flex flex-col items-center">
                            <Search size={48} className="text-gray-200 mb-4"/>
                            <p className="text-lg font-medium text-gray-400">No requests found</p>
                            <p className="text-sm">Try adjusting your filters or search term.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* SLA Banner */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
        <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 flex gap-3 items-start">
          <Info className="text-amber-500 flex-shrink-0" size={20}/>
          <div>
            <p className="text-sm font-semibold text-amber-800">Facilities SLA Notice</p>
            <p className="text-xs text-amber-700 mt-1">
              Requests should be submitted at least <span className="font-bold">2 business days</span> in advance. 
              Late submissions may not be fulfilled based on staff availability.
            </p>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-gray-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <p className="text-xs text-gray-400 uppercase tracking-widest font-bold">
            Internal Operations & Facilities Management System
          </p>
        </div>
      </footer>
    </div>
  );
}