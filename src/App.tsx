import React, { useState, useMemo, useCallback, useEffect } from 'react';
import Papa from 'papaparse';
import { UploadCloud, FileSpreadsheet, Trash2, Filter, Plus, Download, BarChart2, Users, BookOpen, CheckCircle, Settings, LogOut, LogIn, TrendingUp, Award, Clock, Trophy, AlertCircle, ShieldAlert, Lock, X, Mail, Calendar, Activity, ChevronRight, ArrowUpDown, Medal } from 'lucide-react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, LabelList, FunnelChart, Funnel } from 'recharts';
import { motion } from 'motion/react';

import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Select } from './components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './components/ui/table';

import { supabase, signInWithEmail, signUpWithEmail, logout } from './supabase';
import { User } from '@supabase/supabase-js';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleSupabaseError(error: any, operationType: string, path: string | null) {
  console.error(`Supabase Error (${operationType} @ ${path}):`, error);
  throw new Error(error.message || String(error));
}

const shortenCourseName = (name: string) => {
  const match = name.match(/E-learning\s*-\s*([^,]+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }

  let clean = name.replace(/\.csv$/i, '');
  clean = clean.replace(/^(Khóa học|Course|Lớp)\s+/i, '');
  clean = clean.replace(/^\[.*?\]\s*/, '');
  clean = clean.replace(/^\d+\s*-\s*/, '');
  if (clean.length > 20) {
    return clean.substring(0, 20).trim() + '...';
  }
  return clean;
};

// --- Types ---
type StudentHistoryEntry = {
  updatedAt: string;
  snapshotId: string;
  courses: Record<string, Record<string, any>>;
};

type StudentProfile = Record<string, any> & {
  courses: Record<string, Record<string, any>>;
  history?: StudentHistoryEntry[];
};

type FilterRule = {
  id: string;
  field: string;
  operator: string;
  value: string;
  courseName?: string;
};

const OPERATORS = [
  { value: 'contains', label: 'Chứa' },
  { value: 'equals', label: 'Bằng' },
  { value: 'greaterThan', label: 'Lớn hơn (>)' },
  { value: 'lessThan', label: 'Nhỏ hơn (<)' },
  { value: 'isEmpty', label: 'Trống' },
  { value: 'isNotEmpty', label: 'Không trống' },
];

const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f59e0b'];

const ALLOWED_EMAILS = [
  'chauhoangbao.chb@gmail.com'
];

function AccessDenied({ email, onLogout }: { email: string, onLogout: () => void }) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <Card className="border-none shadow-2xl overflow-hidden">
          <div className="h-2 bg-red-500"></div>
          <CardHeader className="text-center pt-10 pb-6">
            <div className="w-20 h-20 bg-red-50 rounded-3xl flex items-center justify-center mx-auto mb-6">
              <ShieldAlert className="w-10 h-10 text-red-500" />
            </div>
            <CardTitle className="text-2xl font-display text-slate-900">Chờ duyệt truy cập</CardTitle>
            <CardDescription className="text-base mt-2">
              Tài khoản <span className="font-semibold text-slate-900">{email}</span> đã được đăng ký nhưng chưa được Admin duyệt.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-10 px-8 flex flex-col gap-4">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex items-start gap-3">
              <Lock className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
              <p className="text-sm text-slate-600 leading-relaxed">
                Vui lòng liên hệ với Admin **chauhoangbao.chb@gmail.com** để yêu cầu kích hoạt tài khoản của bạn.
              </p>
            </div>
            <Button 
              variant="outline"
              onClick={onLogout}
              className="w-full h-12 rounded-xl border-slate-200 hover:bg-slate-50 flex items-center justify-center gap-2"
            >
              <LogOut className="w-5 h-5" />
              Đăng xuất và thử lại
            </Button>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

const calculateKPIs = (data: StudentProfile[], teamMembers: string[] = []) => {
  if (data.length === 0) return null;
  
  const totalUsers = data.length;
  let totalEnrollments = 0;
  let totalCompleted = 0;
  let totalInProgress = 0;
  let totalNotStarted = 0;

  const courseStats: Record<string, { enrolled: number, completed: number, inProgress: number, notStarted: number, totalPct: number }> = {};
  const enrollmentCounts: Record<number, number> = {};
  const courseFunnels: Record<string, { range: string, count: number }[]> = {};

  data.forEach(profile => {
    const enrollments = parseInt(profile['Enrollments'] || '0', 10);
    if (!isNaN(enrollments)) totalEnrollments += enrollments;

    const numCourses = Object.keys(profile.courses).length;
    enrollmentCounts[numCourses] = (enrollmentCounts[numCourses] || 0) + 1;

    Object.entries(profile.courses).forEach(([courseName, courseData]) => {
      if (!courseStats[courseName]) {
        courseStats[courseName] = { enrolled: 0, completed: 0, inProgress: 0, notStarted: 0, totalPct: 0 };
      }
      if (!courseFunnels[courseName]) {
        courseFunnels[courseName] = [
          { range: '0% - 20%', count: 0 },
          { range: '20% - 40%', count: 0 },
          { range: '40% - 60%', count: 0 },
          { range: '60% - 80%', count: 0 },
          { range: '80% - 100%', count: 0 },
        ];
      }
      courseStats[courseName].enrolled++;

      const pctCompleted = parseFloat(courseData['% Completed'] || '0');
      courseStats[courseName].totalPct += pctCompleted;

      if (pctCompleted <= 20) courseFunnels[courseName][0].count++;
      else if (pctCompleted <= 40) courseFunnels[courseName][1].count++;
      else if (pctCompleted <= 60) courseFunnels[courseName][2].count++;
      else if (pctCompleted <= 80) courseFunnels[courseName][3].count++;
      else courseFunnels[courseName][4].count++;

      if (pctCompleted === 100) {
        totalCompleted++;
        courseStats[courseName].completed++;
      } else if (pctCompleted > 0) {
        totalInProgress++;
        courseStats[courseName].inProgress++;
      } else {
        totalNotStarted++;
        courseStats[courseName].notStarted++;
      }
    });
  });

  const avgCompletion = totalEnrollments > 0 ? (totalCompleted / totalEnrollments) * 100 : 0;

  const coursePerformance = Object.entries(courseStats).map(([name, stats]) => ({
    name,
    shortName: shortenCourseName(name),
    enrolled: stats.enrolled,
    completed: stats.completed,
    inProgress: stats.inProgress,
    notStarted: stats.notStarted,
    avgCompletion: stats.enrolled > 0 ? (stats.totalPct / stats.enrolled).toFixed(1) : '0'
  })).sort((a, b) => b.enrolled - a.enrolled);

  const enrollmentDistribution = Object.entries(enrollmentCounts).map(([count, users]) => ({
    courses: `${count} Khóa học`,
    users
  }));

  const completionTrend: Record<string, number> = {};
  data.forEach(profile => {
    Object.values(profile.courses).forEach(courseData => {
      const completedAt = courseData['Completed At'];
      if (completedAt) {
        const date = new Date(completedAt);
        if (!isNaN(date.getTime())) {
          const dateStr = date.toISOString().split('T')[0];
          completionTrend[dateStr] = (completionTrend[dateStr] || 0) + 1;
        }
      }
    });
  });

  const trendData = Object.entries(completionTrend)
    .map(([date, count]) => ({ 
      date: new Date(date).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }), 
      count,
      rawDate: date 
    }))
    .sort((a, b) => a.rawDate.localeCompare(b.rawDate))
    .slice(-14); // Show last 14 days of activity

  const topStudents = data
    .filter(p => {
      const email = (p['Email'] || p.Email || '').toLowerCase();
      return !ALLOWED_EMAILS.some(adminEmail => adminEmail.toLowerCase() === email) && 
             !teamMembers.some(teamEmail => teamEmail.toLowerCase() === email);
    })
    .map(p => {
      let completed = 0;
      let totalPct = 0;
      const courses = Object.values(p.courses);
      courses.forEach(c => {
        const pct = parseFloat(c['% Completed'] || '0');
        if (pct === 100) completed++;
        totalPct += pct;
      });
      const avgPct = courses.length > 0 ? totalPct / courses.length : 0;
      return {
        name: `${p['First Name'] || ''} ${p['Last Name'] || ''}`.trim() || p['Email'],
        email: p['Email'] || p.Email,
        completedCourses: completed,
        avgCompletion: avgPct,
        totalCourses: courses.length
      };
    })
    .sort((a, b) => {
      if (b.completedCourses !== a.completedCourses) return b.completedCourses - a.completedCourses;
      return b.avgCompletion - a.avgCompletion;
    })
    .slice(0, 10); // Top 10 students

  return {
    totalUsers,
    totalEnrollments,
    totalNotStarted,
    avgCompletion: avgCompletion.toFixed(1),
    statusData: [
      { name: 'Đã hoàn thành', value: totalCompleted },
      { name: 'Đang học', value: totalInProgress },
      { name: 'Chưa bắt đầu', value: totalNotStarted },
    ],
    coursePerformance,
    enrollmentDistribution,
    trendData,
    courseFunnels,
    topStudents,
    leaderboards: {
      mostCompleted: [...coursePerformance].sort((a, b) => b.completed - a.completed).slice(0, 3),
      mostUncompleted: [...coursePerformance].sort((a, b) => (b.inProgress + b.notStarted) - (a.inProgress + a.notStarted)).slice(0, 3),
      mostEnrolled: [...coursePerformance].sort((a, b) => b.enrolled - a.enrolled).slice(0, 3)
    }
  };
};

function LoginView({ onLogin, onRegister }: { onLogin: (e: string, p: string) => Promise<void>, onRegister: (e: string, p: string) => Promise<void> }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      if (isSignUp) {
        await onRegister(email, password);
        alert("Đăng ký thành công! Vui lòng chờ Admin duyệt quyền truy cập.");
      } else {
        await onLogin(email, password);
      }
    } catch (error: any) {
      alert(error.message || "Có lỗi xảy ra");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <Card className="border-none shadow-2xl overflow-hidden">
          <div className="h-2 bg-blue-600"></div>
          <CardHeader className="text-center pt-10 pb-6">
            <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <BookOpen className="w-8 h-8 text-blue-600" />
            </div>
            <CardTitle className="text-2xl font-display text-slate-900">E-learning Data Hub</CardTitle>
            <CardDescription className="text-base mt-1">
              {isSignUp ? 'Tạo tài khoản mới' : 'Đăng nhập vào hệ thống nội bộ'}
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-8 px-8">
            <form onSubmit={handleSubmit} className="space-box flex flex-col gap-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input 
                  id="email" 
                  type="email" 
                  placeholder="name@company.com" 
                  value={email} 
                  onChange={(e) => setEmail(e.target.value)} 
                  required 
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Mật khẩu</Label>
                <Input 
                  id="password" 
                  type="password" 
                  placeholder="••••••••" 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  required 
                />
              </div>
              <Button type="submit" disabled={isLoading} className="w-full h-11 mt-2 bg-blue-600 hover:bg-blue-700">
                {isLoading ? 'Đang xử lý...' : (isSignUp ? 'Đăng ký' : 'Đăng nhập')}
              </Button>
              <button 
                type="button" 
                onClick={() => setIsSignUp(!isSignUp)}
                className="text-sm text-blue-600 hover:underline mt-2"
              >
                {isSignUp ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký ngay'}
              </button>
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'data' | 'settings'>('dashboard');
  const [viewMode, setViewMode] = useState<'student' | 'course'>('student');
  
  // Auth State
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  // Data State
  const [masterFile, setMasterFile] = useState<File | null>(null);
  const [childFiles, setChildFiles] = useState<{file: File, name: string}[]>([]);
  const [mappedData, setMappedData] = useState<StudentProfile[]>([]);
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [appMetadata, setAppMetadata] = useState<any>(null);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');
  const [selectedFunnelCourse, setSelectedFunnelCourse] = useState<string>('');
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);
  const [chartSorts, setChartSorts] = useState<Record<string, 'none' | 'asc' | 'desc'>>({
    enrolled: 'none',
    completed: 'none',
    inProgress: 'none',
    notStarted: 'none'
  });

  // Filter State
  const [filterLogic, setFilterLogic] = useState<'AND' | 'OR'>('AND');
  const [filterRules, setFilterRules] = useState<FilterRule[]>([]);
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedStudent, setSelectedStudent] = useState<StudentProfile | null>(null);

  const isAllowed = useMemo(() => {
    if (!user?.email) return false;
    const email = user.email.toLowerCase();
    return ALLOWED_EMAILS.some(e => e.toLowerCase() === email) || 
           teamMembers.some(e => e.toLowerCase() === email);
  }, [user, teamMembers]);

  useEffect(() => {
    // Check initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setIsAuthReady(true);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setIsAuthReady(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user || !isAllowed) {
      if (isAuthReady && !user) setIsLoadingData(false);
      return;
    }

    setIsLoadingData(true);

    // Fetch Metadata
    const fetchMeta = async () => {
      const { data, error } = await supabase.from('metadata').select('*').eq('id', 'app').single();
      if (error && error.code !== 'PGRST116') {
         handleSupabaseError(error, 'GET', 'metadata/app');
      } else if (data) {
        setAppMetadata({
          ...data,
          lastUpdatedAt: data.last_updated_at ? { toDate: () => new Date(data.last_updated_at) } : null,
          lastUpdatedBy: data.last_updated_by,
          masterFileName: data.master_file_name,
          childFiles: data.child_files
        });
      }
    };

    // Fetch Students
    const fetchStudents = async () => {
      const { data, error } = await supabase.from('students').select('*');
      if (error) {
        handleSupabaseError(error, 'LIST', 'students');
      } else {
        setMappedData((data || []).map(s => ({
          ...s,
          'Email': s.email,
          'First Name': s.first_name,
          'Last Name': s.last_name,
          'Enrollments': s.enrollments,
          'Last sign in': s.last_sign_in,
          'Date created': s.date_created,
          courses: s.courses || {},
          history: s.history || []
        })));
      }
      setIsLoadingData(false);
    };

    // Fetch Snapshots
    const fetchSnapshots = async () => {
      const { data, error } = await supabase.from('snapshots').select('*').order('created_at', { ascending: false });
      if (error) {
        handleSupabaseError(error, 'LIST', 'snapshots');
      } else {
        setSnapshots((data || []).map(snap => ({
           ...snap,
           createdAt: { toMillis: () => new Date(snap.created_at).getTime() }
        })));
      }
    };

    fetchMeta();
    fetchStudents();
    fetchSnapshots();

    // Setup Realtime subscriptions (optional, but good for keeping in sync)
    const studentsSub = supabase.channel('custom-all-channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, () => {
        fetchStudents();
      })
      .subscribe();

    return () => {
      studentsSub.unsubscribe();
    };
  }, [user, isAuthReady, isAllowed]);

  useEffect(() => {
    if (!user || !isAuthReady) return;

    const fetchTeam = async () => {
      const { data, error } = await supabase.from('team_members').select('email');
      if (error) {
        console.log("Team access restricted:", error.message);
        setIsLoadingData(false);
      } else {
        setTeamMembers(data.map(d => d.email));
      }
    };
    
    fetchTeam();
  }, [user, isAuthReady]);

  // --- File Handling ---
  const handleMasterUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setMasterFile(e.target.files[0]);
    }
  };

  const handleChildUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = Array.from(e.target.files as FileList);
      const existingPendingNames = new Set(childFiles.map(f => f.file.name));
      const existingProcessedNames = new Set((appMetadata?.childFiles || []).map((cf: any) => cf.fileName));
      const duplicates: string[] = [];
      
      const newFiles = selectedFiles.filter(f => {
        if (existingPendingNames.has(f.name) || existingProcessedNames.has(f.name)) {
          duplicates.push(f.name);
          return false;
        }
        return true;
      }).map((f: File) => {
        const fileNameNoExt = f.name.replace(/\.[^/.]+$/, "");
        // Extract part after "e-learning" (case insensitive), handling common separators like " - "
        const match = fileNameNoExt.match(/e-learning\s*[-–—]?\s*(.*)/i);
        const extractedName = match ? match[1].trim() : fileNameNoExt;
        
        return {
          file: f,
          name: extractedName || fileNameNoExt
        };
      });

      if (duplicates.length > 0) {
        alert(`Các tệp sau đã có trong danh sách hoặc đã được xử lý và đã bị bỏ qua: ${duplicates.join(', ')}`);
      }

      if (newFiles.length > 0) {
        setChildFiles(prev => [...prev, ...newFiles]);
      }
      
      // Reset input value so the same file can be selected again if removed
      e.target.value = '';
    }
  };

  const removeChildFile = (index: number) => {
    setChildFiles(prev => prev.filter((_, i) => i !== index));
  };

  const updateChildFileName = (index: number, newName: string) => {
    setChildFiles(prev => prev.map((item, i) => i === index ? { ...item, name: newName } : item));
  };

  const parseCSV = (file: File): Promise<any[]> => {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => resolve(results.data),
        error: (error) => reject(error)
      });
    });
  };

  const clearAllData = async () => {
    if (!user) return;
    if (!confirm("Bạn có chắc chắn muốn xóa TẤT CẢ dữ liệu học viên và đặt lại cơ sở dữ liệu không? Hành động này không thể hoàn tác.")) return;

    setIsProcessing(true);
    try {
      const { error: delError } = await supabase.from('students').delete().neq('email', '');
      if (delError) throw delError;

      const { error: metaError } = await supabase.from('metadata').upsert({
        id: 'app',
        last_updated_by: user.email || 'Không rõ',
        last_updated_at: new Date().toISOString(),
        total_students: 0,
        master_file_name: null,
        child_files: []
      });
      if (metaError) throw metaError;

      alert("Đã xóa tất cả dữ liệu thành công.");
    } catch (error) {
      console.error("Error clearing data:", error);
      alert("Xóa dữ liệu thất bại.");
    } finally {
      setIsProcessing(false);
    }
  };

  const deleteProcessedFile = async (courseName: string) => {
    if (!user) return;
    if (!confirm(`Bạn có chắc chắn muốn xóa tất cả dữ liệu cho khóa học "${courseName}" không? Hành động này không thể hoàn tác.`)) return;

    setIsProcessing(true);
    try {
      // Update each student row to remove this course
      const { data: students, error: fetchError } = await supabase.from('students').select('email, courses');
      if (fetchError) throw fetchError;

      const updates = students.map(s => {
        const updatedCourses = { ...s.courses };
        delete updatedCourses[courseName];
        return { email: s.email, courses: updatedCourses };
      });

      const { error: upError } = await supabase.from('students').upsert(updates);
      if (upError) throw upError;

      // Update metadata
      const updatedChildFiles = (appMetadata?.childFiles || []).filter((cf: any) => cf.name !== courseName);
      const { error: metaError } = await supabase.from('metadata').upsert({
        id: 'app',
        last_updated_by: user.email || 'Không rõ',
        last_updated_at: new Date().toISOString(),
        child_files: updatedChildFiles
      });
      if (metaError) throw metaError;

      alert(`Đã xóa thành công khóa học "${courseName}"`);
    } catch (error) {
      console.error("Error deleting course:", error);
      alert("Xóa dữ liệu khóa học thất bại.");
    } finally {
      setIsProcessing(false);
    }
  };

  const processData = async () => {
    if (!user) return;
    if (!masterFile && (!appMetadata || !appMetadata.masterFileName)) {
      alert("Vui lòng tải lên tệp Master trước.");
      return;
    }
    if (!masterFile && childFiles.length === 0) {
      alert("Vui lòng chọn các tệp để tải lên.");
      return;
    }

    setIsProcessing(true);
    try {
      let profiles: Record<string, StudentProfile> = {};
      
      if (masterFile) {
        const masterData = await parseCSV(masterFile);
        masterData.forEach(row => {
          const email = row['Email'];
          if (email) {
            profiles[email] = { ...row, courses: {} };
          }
        });
      } else {
        mappedData.forEach(profile => {
          const email = profile['Email'] || profile.Email;
          if (email) {
            profiles[email] = { ...profile };
          }
        });
      }
      
      const childDataMap: Record<string, any[]> = {};
      for (const item of childFiles) {
        childDataMap[item.name] = await parseCSV(item.file);
      }

      Object.entries(childDataMap).forEach(([courseName, data]) => {
        data.forEach(row => {
          const email = row['Email'];
          if (email && profiles[email]) {
            profiles[email].courses[courseName] = row;
          }
        });
      });

      const profilesArray = Object.values(profiles);
      const nowIso = new Date().toISOString();

      // Fetch existing students to preserve history
      const { data: existingData, error: fetchError } = await supabase.from('students').select('email, courses, history');
      if (fetchError) throw fetchError;
      
      const existingStudents: Record<string, any> = {};
      (existingData || []).forEach(s => {
        existingStudents[s.email] = s;
      });

      // Prepare Upsert Data
      const upsertData = profilesArray.map(profile => {
        const email = profile['Email'] || profile.Email;
        const existing = existingStudents[email];
        let history = existing?.history || [];
        
        if (existing && Object.keys(existing.courses || {}).length > 0) {
          history = [
            {
              updatedAt: nowIso,
              snapshotId: 'temp_id', 
              courses: existing.courses
            },
            ...history
          ].slice(0, 20);
        }

        return {
          email,
          first_name: profile['First Name'],
          last_name: profile['Last Name'],
          enrollments: profile['Enrollments'],
          last_sign_in: profile['Last sign in'],
          date_created: profile['Date created'],
          courses: profile.courses,
          history,
          updated_at: nowIso
        };
      });

      // Split into batches of 200 to avoid request size limits
      const batchSize = 200;
      for (let i = 0; i < upsertData.length; i += batchSize) {
        const chunk = upsertData.slice(i, i + batchSize);
        const { error: upError } = await supabase.from('students').upsert(chunk);
        if (upError) throw upError;
      }

      // Update Metadata
      const newChildFiles = childFiles.map(cf => ({ name: cf.name, fileName: cf.file.name }));
      const existingChildFiles = masterFile ? [] : (appMetadata?.childFiles || []);
      const filteredExisting = existingChildFiles.filter((ecf: any) => !newChildFiles.some(ncf => ncf.name === ecf.name));
      const combinedChildFiles = [...filteredExisting, ...newChildFiles];

      const { error: metaError } = await supabase.from('metadata').upsert({
        id: 'app',
        last_updated_by: user.email || 'Không rõ',
        last_updated_at: nowIso,
        total_students: profilesArray.length,
        master_file_name: masterFile ? masterFile.name : appMetadata.masterFileName,
        child_files: combinedChildFiles
      });
      if (metaError) throw metaError;

      // Save Snapshot
      const snapshotKPIs = calculateKPIs(profilesArray, teamMembers);
      if (snapshotKPIs) {
        await supabase.from('snapshots').insert({
          kpis: snapshotKPIs,
          created_at: nowIso,
          created_by: user.email || 'Không rõ',
          total_students: profilesArray.length,
          master_file_name: masterFile ? masterFile.name : appMetadata?.masterFileName,
          child_files: combinedChildFiles
        });
      }

      setMasterFile(null);
      setChildFiles([]);
      setActiveTab('dashboard');
      alert("Cập nhật cơ sở dữ liệu thành công!");
    } catch (error: any) {
      console.error("Error processing data:", error);
      alert(`Xử lý dữ liệu thất bại: ${error.message || error.details || "Lỗi không xác định"}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // --- Derived Data & KPIs ---
  const courseNames = useMemo(() => {
    const names = new Set<string>();
    mappedData.forEach(profile => {
      Object.keys(profile.courses).forEach(course => names.add(course));
    });
    return Array.from(names);
  }, [mappedData]);

  useEffect(() => {
    if (courseNames.length > 0 && !selectedFunnelCourse) {
      setSelectedFunnelCourse(courseNames[0]);
    }
  }, [courseNames, selectedFunnelCourse]);

  const kpis = useMemo(() => calculateKPIs(mappedData, teamMembers), [mappedData, teamMembers]);

  const displayKpis = useMemo(() => {
    if (selectedSnapshotId) {
      const snap = snapshots.find(s => s.id === selectedSnapshotId);
      if (snap && snap.kpis) return snap.kpis;
    }
    return kpis;
  }, [kpis, snapshots, selectedSnapshotId]);

  const previousKpis = useMemo(() => {
    if (snapshots.length === 0) return null;
    
    if (!selectedSnapshotId) {
      // Current data is selected, previous is the most recent snapshot
      return snapshots[0].kpis;
    } else {
      // A snapshot is selected, previous is the one before it
      const index = snapshots.findIndex(s => s.id === selectedSnapshotId);
      if (index >= 0 && index < snapshots.length - 1) {
        return snapshots[index + 1].kpis;
      }
    }
    return null;
  }, [snapshots, selectedSnapshotId]);

  // --- Filtering ---
  const addFilterRule = () => {
    setFilterRules([...filterRules, {
      id: Math.random().toString(36).substr(2, 9),
      field: 'Email',
      operator: 'contains',
      value: '',
    }]);
  };

  const updateFilterRule = (id: string, updates: Partial<FilterRule>) => {
    setFilterRules(rules => rules.map(r => r.id === id ? { ...r, ...updates } : r));
  };

  const removeFilterRule = (id: string) => {
    setFilterRules(rules => rules.filter(r => r.id !== id));
  };

  const filteredData = useMemo(() => {
    if (filterRules.length === 0) return mappedData;

    return mappedData.filter(profile => {
      if (!profile) return false;
      const results = filterRules.map(rule => {
        let fieldValue: any;
        
        if (rule.field.startsWith('course:')) {
          const fieldName = rule.field.replace('course:', '');
          
          if (rule.courseName) {
            if (!profile.courses[rule.courseName]) return false;
            fieldValue = profile.courses[rule.courseName][fieldName];
          } else {
            // If no course is specified, check if ANY course matches the rule
            const anyCourseMatches = Object.values(profile.courses).some(courseData => {
              const val = courseData[fieldName];
              if (rule.operator === 'isEmpty') return !val || String(val).trim() === '';
              if (rule.operator === 'isNotEmpty') return val && String(val).trim() !== '';
              if (val === undefined || val === null) return false;
              
              const strVal = String(val).toLowerCase();
              const targetVal = String(rule.value).toLowerCase();
              
              switch (rule.operator) {
                case 'equals': return strVal === targetVal;
                case 'contains': return strVal.includes(targetVal);
                case 'greaterThan': return parseFloat(strVal) > parseFloat(targetVal);
                case 'lessThan': return parseFloat(strVal) < parseFloat(targetVal);
                default: return true;
              }
            });
            return anyCourseMatches;
          }
        } else if (rule.field === '_courseCount') {
          fieldValue = Object.keys(profile.courses || {}).length;
        } else {
          fieldValue = profile[rule.field];
        }

        if (rule.operator === 'isEmpty') return !fieldValue || String(fieldValue).trim() === '';
        if (rule.operator === 'isNotEmpty') return fieldValue && String(fieldValue).trim() !== '';

        if (fieldValue === undefined || fieldValue === null) return false;

        const strVal = String(fieldValue).toLowerCase();
        const targetVal = String(rule.value).toLowerCase();

        switch (rule.operator) {
          case 'equals': return strVal === targetVal;
          case 'contains': return strVal.includes(targetVal);
          case 'greaterThan': return parseFloat(strVal) > parseFloat(targetVal);
          case 'lessThan': return parseFloat(strVal) < parseFloat(targetVal);
          default: return true;
        }
      });

      return filterLogic === 'AND' ? results.every(r => r) : results.some(r => r);
    });
  }, [mappedData, filterRules, filterLogic]);

  const filteredEnrollments = useMemo(() => {
    const allEnrollments: any[] = [];
    mappedData.forEach(student => {
      if (!student || !student.courses) return;
      Object.entries(student.courses).forEach(([courseName, courseData]) => {
        if (!courseData) return;
        allEnrollments.push({
          ...(student as any),
          courseName,
          courseData: courseData as any,
          // For filtering
          ...(courseData as any)
        });
      });
    });

    if (filterRules.length === 0) return allEnrollments;

    return allEnrollments.filter(enrollment => {
      const results = filterRules.map(rule => {
        let fieldValue: any;
        
        if (rule.field.startsWith('course:')) {
          const fieldName = rule.field.replace('course:', '');
          // If the rule specifies a course, it must match THIS enrollment's course
          // If no course is specified, it applies to the current enrollment's course data
          if (rule.courseName && rule.courseName !== enrollment.courseName) return false;
          fieldValue = enrollment.courseData[fieldName];
        } else if (rule.field === '_courseCount') {
          fieldValue = Object.keys(enrollment.courses || {}).length;
        } else {
          fieldValue = enrollment[rule.field];
        }

        if (rule.operator === 'isEmpty') return !fieldValue || String(fieldValue).trim() === '';
        if (rule.operator === 'isNotEmpty') return fieldValue && String(fieldValue).trim() !== '';

        if (fieldValue === undefined || fieldValue === null) return false;

        const strVal = String(fieldValue).toLowerCase();
        const targetVal = String(rule.value).toLowerCase();

        switch (rule.operator) {
          case 'equals': return strVal === targetVal;
          case 'contains': return strVal.includes(targetVal);
          case 'greaterThan': return parseFloat(strVal) > parseFloat(targetVal);
          case 'lessThan': return parseFloat(strVal) < parseFloat(targetVal);
          default: return true;
        }
      });

      return filterLogic === 'AND' ? results.every(r => r) : results.some(r => r);
    });
  }, [mappedData, filterRules, filterLogic]);

  const groupedEnrollments = useMemo(() => {
    const groups: Record<string, any[]> = {};
    filteredEnrollments.forEach(enrollment => {
      if (!groups[enrollment.courseName]) groups[enrollment.courseName] = [];
      groups[enrollment.courseName].push(enrollment);
    });
    return groups;
  }, [filteredEnrollments]);

  // --- Pagination ---
  const currentData = useMemo(() => {
    if (viewMode === 'student') {
      return filteredData.filter(Boolean);
    } else {
      return Object.keys(groupedEnrollments).sort();
    }
  }, [viewMode, filteredData, groupedEnrollments]);

  const itemsPerPage = viewMode === 'student' ? 20 : 10; // Show 10 courses per page in course view
  const totalPages = Math.ceil(currentData.length / itemsPerPage);
  
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return currentData.slice(start, start + itemsPerPage);
  }, [currentData, currentPage, itemsPerPage]);

  const paginatedGroupedData = useMemo(() => {
    if (viewMode === 'student') return null;
    const groups: Record<string, any[]> = {};
    paginatedData.forEach(courseName => {
      if (courseName && typeof courseName === 'string') {
        groups[courseName] = groupedEnrollments[courseName] || [];
      }
    });
    return groups;
  }, [paginatedData, viewMode, groupedEnrollments]);

  // --- Export ---
  const exportToCSV = () => {
    if (filteredEnrollments.length === 0) return;

    // Flatten data for enrollment-based export
    const exportData = filteredEnrollments.map(enrollment => {
      const row: Record<string, any> = {
        'Tên khóa học': enrollment.courseName,
        'Email': enrollment.Email,
        'Họ': enrollment['First Name'],
        'Tên': enrollment['Last Name'],
        ...enrollment.courseData
      };
      
      // Remove redundant fields from courseData if they were already added
      delete row['Email'];
      delete row['First Name'];
      delete row['Last Name'];
      
      // Re-add them with Vietnamese headers for clarity
      return {
        'Khóa học': enrollment.courseName,
        'Email': enrollment.Email,
        'Họ': enrollment['First Name'],
        'Tên': enrollment['Last Name'],
        ...enrollment.courseData
      };
    });

    const csv = Papa.unparse(exportData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'bao_cao_khoa_hoc.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- Render Helpers ---
  const renderSettingsView = () => (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="space-y-8 max-w-4xl mx-auto pb-12"
    >
      <div className="mb-8">
        <h2 className="text-3xl font-display font-bold text-slate-900 tracking-tight">Cài đặt</h2>
        <p className="text-slate-500 mt-2 text-lg">Quản lý nguồn dữ liệu và quyền truy cập nhóm.</p>
      </div>

      <Card className="border-none shadow-sm bg-white/50 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl font-display"><Settings className="w-5 h-5 text-blue-500"/> Tổng quan dữ liệu</CardTitle>
          <CardDescription className="text-base">
            Trạng thái hệ thống hiện tại và thông tin nguồn dữ liệu.
          </CardDescription>
          {appMetadata && (
            <div className="mt-6 space-y-6">
              <div className="p-4 bg-blue-50/50 border border-blue-100 text-blue-800 rounded-xl text-sm flex flex-col sm:flex-row gap-4 sm:gap-8">
                <div>
                  <span className="block text-blue-500/70 text-xs uppercase tracking-wider font-semibold mb-1">Cập nhật lần cuối bởi</span>
                  <span className="font-medium">{appMetadata.lastUpdatedBy}</span>
                </div>
                <div>
                  <span className="block text-blue-500/70 text-xs uppercase tracking-wider font-semibold mb-1">Cập nhật lần cuối lúc</span>
                  <span className="font-medium">{appMetadata.lastUpdatedAt?.toDate ? appMetadata.lastUpdatedAt.toDate().toLocaleString() : 'Không rõ'}</span>
                </div>
                <div>
                  <span className="block text-blue-500/70 text-xs uppercase tracking-wider font-semibold mb-1">Tổng số học viên</span>
                  <span className="font-medium">{appMetadata.totalStudents}</span>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-500" /> Nguồn dữ liệu hiện tại
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-white rounded-xl border border-slate-100 shadow-sm flex items-center justify-between group">
                    <div>
                      <span className="block text-slate-400 text-[10px] uppercase font-bold mb-1">Tệp Master</span>
                      <span className="font-medium text-slate-700 truncate block max-w-[200px]" title={appMetadata.masterFileName || 'Không rõ'}>
                        {appMetadata.masterFileName || 'Chưa có tệp master'}
                      </span>
                    </div>
                    {appMetadata.masterFileName && (
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-8 w-8 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={clearAllData}
                        title="Xóa tất cả dữ liệu học viên"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                  {appMetadata?.childFiles && appMetadata.childFiles.length > 0 && (
                    <div className="p-4 bg-white rounded-xl border border-slate-100 shadow-sm sm:col-span-2">
                      <span className="block text-slate-400 text-[10px] uppercase font-bold mb-2">Khóa học đã xử lý ({appMetadata?.childFiles?.length || 0})</span>
                      <div className="flex flex-wrap gap-2">
                        {appMetadata.childFiles.map((cf: any, i: number) => (
                          <div key={i} className="px-3 py-1.5 bg-amber-50 text-amber-700 rounded-lg text-xs font-medium border border-amber-100 flex items-center gap-2 group relative">
                            <BookOpen className="w-3 h-3" />
                            <span>{cf.name}</span>
                            <span className="text-[10px] opacity-60 italic">({cf.fileName})</span>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              className="h-5 w-5 ml-1 text-amber-400 hover:text-red-600 hover:bg-red-50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                              onClick={() => deleteProcessedFile(cf.name)}
                              title="Xóa dữ liệu khóa học này"
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </CardHeader>
      </Card>

      {/* Quản lý thành viên (Duyệt người dùng) */}
      <Card className="border-none shadow-xl shadow-slate-200/50 bg-white overflow-hidden">
        <div className="h-1.5 bg-indigo-500"></div>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <CardTitle className="text-xl">Quản lý thành viên & Duyệt truy cập</CardTitle>
              <CardDescription>Cấp quyền cho người dùng mới để họ có thể vào hệ thống</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex gap-2">
            <Input 
              id="new-member-email"
              placeholder="Nhập email người dùng mới (ví dụ: colleague@gmail.com)" 
              className="h-12 rounded-xl"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const input = e.currentTarget;
                  const email = input.value.trim().toLowerCase();
                  if (email) {
                    const addMember = async () => {
                      const { error } = await supabase.from('team_members').upsert({
                        email,
                        added_by: user?.email,
                        added_at: new Date().toISOString()
                      });
                      if (error) alert("Lỗi: " + error.message);
                      else {
                        input.value = '';
                        setTeamMembers(prev => [...new Set([...prev, email])]);
                        alert("Đã duyệt thành công cho " + email);
                      }
                    };
                    addMember();
                  }
                }
              }}
            />
            <Button 
              className="h-12 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700"
              onClick={() => {
                const input = document.getElementById('new-member-email') as HTMLInputElement;
                const email = input.value.trim().toLowerCase();
                if (email) {
                  const addMember = async () => {
                    const { error } = await supabase.from('team_members').upsert({
                      email,
                      added_by: user?.email,
                      added_at: new Date().toISOString()
                    });
                    if (error) alert("Lỗi: " + error.message);
                    else {
                      input.value = '';
                      setTeamMembers(prev => [...new Set([...prev, email])]);
                      alert("Đã duyệt thành công cho " + email);
                    }
                  };
                  addMember();
                }
              }}
            >
              <Plus className="w-4 h-4 mr-2" /> Duyệt thành viên
            </Button>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              Danh sách thành viên đã duyệt ({teamMembers.length})
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {teamMembers.map((email) => (
                <div key={email} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100 group">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-white rounded-full flex items-center justify-center text-indigo-500 font-bold text-xs border border-slate-100">
                      {email[0].toUpperCase()}
                    </div>
                    <span className="text-sm font-medium text-slate-700">{email}</span>
                  </div>
                  {email !== user?.email && !ALLOWED_EMAILS.includes(email) && (
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-8 w-8 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={async () => {
                        if (confirm(`Xóa quyền truy cập của ${email}?`)) {
                          const { error } = await supabase.from('team_members').delete().eq('email', email);
                          if (error) alert("Không thể xóa.");
                          else setTeamMembers(prev => prev.filter(e => e !== email));
                        }
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-none shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100 pb-6">
          <CardTitle className="flex items-center gap-2 text-xl font-display"><Users className="w-5 h-5 text-emerald-500"/> Tệp Master (Tất cả người dùng)</CardTitle>
          <CardDescription className="text-base">Tải lên tệp CSV chính chứa thông tin chung của học viên.</CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 text-center hover:bg-slate-50 hover:border-emerald-300 transition-all duration-300 mb-6 group cursor-pointer relative">
            <Input type="file" accept=".csv" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" id="master-upload" onChange={handleMasterUpload} />
            <div className="flex flex-col items-center gap-3">
              <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                <UploadCloud className="w-8 h-8 text-emerald-500" />
              </div>
              <span className="text-base font-medium text-slate-900">
                {masterFile ? "Nhấp để thay thế CSV Master" : "Kéo & thả hoặc nhấp để tải lên CSV Master"}
              </span>
              <span className="text-sm text-slate-500">Chỉ cho phép 1 tệp (.csv)</span>
            </div>
          </div>
          
          {masterFile && (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="space-y-3">
              <h4 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Tệp Master đã tải lên</h4>
              <div className="flex items-center justify-between bg-emerald-50/50 px-4 py-3 rounded-xl border border-emerald-100">
                <div className="flex items-center gap-3">
                  <CheckCircle className="w-5 h-5 text-emerald-500" />
                  <span className="truncate max-w-[300px] font-medium text-emerald-900">{masterFile.name}</span>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setMasterFile(null)} className="h-8 w-8 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-full">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </motion.div>
          )}
        </CardContent>
      </Card>

      <Card className="border-none shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100 pb-6">
          <CardTitle className="flex items-center gap-2 text-xl font-display"><BookOpen className="w-5 h-5 text-amber-500"/> Chi tiết khóa học (Tệp con)</CardTitle>
          <CardDescription className="text-base">Tải lên nhiều tệp CSV chứa tiến độ khóa học. Tên tệp sẽ được sử dụng làm Tên khóa học.</CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 text-center hover:bg-slate-50 hover:border-amber-300 transition-all duration-300 mb-6 group cursor-pointer relative">
            <Input type="file" accept=".csv" multiple className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" id="child-upload" onChange={handleChildUpload} />
            <div className="flex flex-col items-center gap-3">
              <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                <FileSpreadsheet className="w-8 h-8 text-amber-500" />
              </div>
              <span className="text-base font-medium text-slate-900">Kéo & thả hoặc nhấp để tải lên CSV con</span>
              <span className="text-sm text-slate-500">Cho phép nhiều tệp (.csv)</span>
            </div>
          </div>
          
          {childFiles.length > 0 && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              <h4 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Tệp đã tải lên ({childFiles.length})</h4>
              <ul className="space-y-3">
                {childFiles.map((item, idx) => (
                  <motion.li initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.05 }} key={idx} className="flex items-center gap-4 bg-slate-50 px-4 py-3 rounded-xl border border-slate-100 group">
                    <div className="w-10 h-10 bg-white rounded-lg shadow-sm flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5 text-amber-500" />
                    </div>
                    <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                      <span className="text-slate-500 text-sm w-32 truncate" title={item.file.name}>{item.file.name}</span>
                      <Input 
                        value={item.name} 
                        onChange={(e) => updateChildFileName(idx, e.target.value)} 
                        placeholder="Tên khóa học..."
                        className="h-10 text-sm flex-1 bg-white border-slate-200 focus-visible:ring-amber-500"
                      />
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => removeChildFile(idx)} className="h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </motion.li>
                ))}
              </ul>
            </motion.div>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end pt-4">
        <Button 
          onClick={processData} 
          disabled={isProcessing || (!masterFile && childFiles.length === 0)} 
          size="lg" 
          className="h-14 px-8 text-lg rounded-xl shadow-lg shadow-blue-500/20 hover:shadow-blue-500/40 transition-all"
        >
          {isProcessing ? (
            <span className="flex items-center gap-2">
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Đang xử lý...
            </span>
          ) : masterFile ? "Làm mới toàn bộ & Cập nhật" : "Thêm tài liệu mới"}
        </Button>
      </div>
    </motion.div>
  );

  const renderDashboardView = () => {
    if (!displayKpis) return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center py-32 text-slate-400">
        <BarChart2 className="w-16 h-16 mb-4 opacity-20" />
        <p className="text-xl font-display">Chưa có dữ liệu được xử lý.</p>
        <p className="text-sm mt-2">Vào Cài đặt để tải lên các tệp CSV của bạn.</p>
      </motion.div>
    );

    const handleSort = (key: string) => {
      let direction: 'asc' | 'desc' = 'desc';
      if (sortConfig && sortConfig.key === key && sortConfig.direction === 'desc') {
        direction = 'asc';
      }
      setSortConfig({ key, direction });
    };

    const getSortedChartData = (key: string) => {
      const sortType = chartSorts[key];
      if (sortType === 'none') return displayKpis.coursePerformance;
      
      return [...displayKpis.coursePerformance].sort((a, b) => {
        const valA = a[key as keyof typeof a] as number;
        const valB = b[key as keyof typeof b] as number;
        return sortType === 'asc' ? valA - valB : valB - valA;
      });
    };

    const toggleChartSort = (key: string) => {
      setChartSorts(prev => ({
        ...prev,
        [key]: prev[key] === 'none' ? 'desc' : prev[key] === 'desc' ? 'asc' : 'none'
      }));
    };

    const sortedCoursePerformance = [...displayKpis.coursePerformance].sort((a, b) => {
      if (!sortConfig) return 0;
      const { key, direction } = sortConfig;
      
      let valA = a[key as keyof typeof a];
      let valB = b[key as keyof typeof b];

      if (key === 'avgCompletion') {
        valA = parseFloat(valA as string);
        valB = parseFloat(valB as string);
      }

      if (valA < valB) return direction === 'asc' ? -1 : 1;
      if (valA > valB) return direction === 'asc' ? 1 : -1;
      return 0;
    });

    const calculateDiff = (current: number, previous: number | undefined) => {
      if (previous === undefined || previous === 0) return null;
      const diff = ((current - previous) / previous) * 100;
      return {
        value: Math.abs(diff).toFixed(1),
        isPositive: diff >= 0
      };
    };

    const usersDiff = calculateDiff(displayKpis.totalUsers, previousKpis?.totalUsers);
    const enrollmentsDiff = calculateDiff(displayKpis.totalEnrollments, previousKpis?.totalEnrollments);
    const completionDiff = calculateDiff(parseFloat(displayKpis.avgCompletion), previousKpis ? parseFloat(previousKpis.avgCompletion) : undefined);
    const notStartedDiff = calculateDiff(displayKpis.totalNotStarted, previousKpis?.totalNotStarted);

    return (
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="space-y-8 pb-12"
      >
        <div className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-3xl font-display font-bold text-slate-900 tracking-tight">Bảng điều khiển</h2>
            <p className="text-slate-500 mt-2 text-lg">Tổng quan về hiệu suất nền tảng e-learning của bạn.</p>
          </div>
          {snapshots.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-slate-600">Dữ liệu hiển thị:</span>
              <Select 
                value={selectedSnapshotId} 
                onChange={(e) => setSelectedSnapshotId(e.target.value)}
                className="w-[280px] bg-white"
              >
                <option value="">Dữ liệu hiện tại</option>
                {snapshots.map(snap => (
                  <option key={snap.id} value={snap.id}>
                    {new Date(snap.createdAt?.toMillis() || 0).toLocaleString('vi-VN')} - {snap.totalStudents} HV
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card className="border-none shadow-sm bg-gradient-to-br from-blue-500 to-blue-600 text-white overflow-hidden relative">
            <div className="absolute right-0 top-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-10 -mt-10" />
            <CardContent className="p-6 relative z-10">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-blue-100 font-medium mb-1">Tổng số người dùng</p>
                  <div className="flex items-baseline gap-2">
                    <h3 className="text-4xl font-display font-bold">{displayKpis.totalUsers.toLocaleString()}</h3>
                    {usersDiff && (
                      <span className={`text-sm font-medium ${usersDiff.isPositive ? 'text-green-300' : 'text-red-300'}`}>
                        {usersDiff.isPositive ? '↑' : '↓'} {usersDiff.value}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-3 bg-white/20 rounded-xl">
                  <Users className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="border-none shadow-sm bg-gradient-to-br from-indigo-500 to-indigo-600 text-white overflow-hidden relative">
            <div className="absolute right-0 top-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-10 -mt-10" />
            <CardContent className="p-6 relative z-10">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-indigo-100 font-medium mb-1">Tổng số lượt đăng ký</p>
                  <div className="flex items-baseline gap-2">
                    <h3 className="text-4xl font-display font-bold">{displayKpis.totalEnrollments.toLocaleString()}</h3>
                    {enrollmentsDiff && (
                      <span className={`text-sm font-medium ${enrollmentsDiff.isPositive ? 'text-green-300' : 'text-red-300'}`}>
                        {enrollmentsDiff.isPositive ? '↑' : '↓'} {enrollmentsDiff.value}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-3 bg-white/20 rounded-xl">
                  <BookOpen className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-gradient-to-br from-emerald-500 to-emerald-600 text-white overflow-hidden relative">
            <div className="absolute right-0 top-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-10 -mt-10" />
            <CardContent className="p-6 relative z-10">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-emerald-100 font-medium mb-1">Hoàn thành trung bình</p>
                  <div className="flex items-baseline gap-2">
                    <h3 className="text-4xl font-display font-bold">{displayKpis.avgCompletion}%</h3>
                    {completionDiff && (
                      <span className={`text-sm font-medium ${completionDiff.isPositive ? 'text-green-300' : 'text-red-300'}`}>
                        {completionDiff.isPositive ? '↑' : '↓'} {completionDiff.value}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-3 bg-white/20 rounded-xl">
                  <Award className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-gradient-to-br from-slate-700 to-slate-800 text-white overflow-hidden relative">
            <div className="absolute right-0 top-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-10 -mt-10" />
            <CardContent className="p-6 relative z-10">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-slate-100 font-medium mb-1">Chưa bắt đầu học</p>
                  <div className="flex items-baseline gap-2">
                    <h3 className="text-4xl font-display font-bold">{displayKpis.totalNotStarted.toLocaleString()}</h3>
                    {notStartedDiff && (
                      <span className={`text-sm font-medium ${notStartedDiff.isPositive ? 'text-green-300' : 'text-red-300'}`}>
                        {notStartedDiff.isPositive ? '↑' : '↓'} {notStartedDiff.value}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-3 bg-white/20 rounded-xl">
                  <Clock className="w-6 h-6 text-white" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="border-none shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg font-display flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" /> Hoàn thành nhiều nhất
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {displayKpis.leaderboards.mostCompleted.map((course, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <span className={`shrink-0 w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold ${i === 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                        {i + 1}
                      </span>
                      <span className="text-sm font-medium text-slate-700 leading-tight break-words" title={course.name}>{course.name}</span>
                    </div>
                    <span className="text-sm font-bold text-emerald-600">{course.completed}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg font-display flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-red-500" /> Chưa hoàn thành nhiều nhất
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {displayKpis.leaderboards.mostUncompleted.map((course, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <span className={`shrink-0 w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold ${i === 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
                        {i + 1}
                      </span>
                      <span className="text-sm font-medium text-slate-700 leading-tight break-words" title={course.name}>{course.name}</span>
                    </div>
                    <span className="text-sm font-bold text-red-600">{course.inProgress + course.notStarted}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg font-display flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-500" /> Đăng ký nhiều nhất
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {displayKpis.leaderboards.mostEnrolled.map((course, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <span className={`shrink-0 w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold ${i === 0 ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                        {i + 1}
                      </span>
                      <span className="text-sm font-medium text-slate-700 leading-tight break-words" title={course.name}>{course.name}</span>
                    </div>
                    <span className="text-sm font-bold text-blue-600">{course.enrolled}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-6">
          <Card className="border-none shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg font-display flex items-center gap-2">
                <Medal className="w-5 h-5 text-yellow-500" /> Top Học Viên Xuất Sắc
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 font-bold rounded-tl-lg w-16 text-center">Hạng</th>
                      <th className="px-4 py-3 font-bold">Học viên</th>
                      <th className="px-4 py-3 font-bold">Email</th>
                      <th className="px-4 py-3 font-bold text-center">Khóa hoàn thành</th>
                      <th className="px-4 py-3 font-bold text-center rounded-tr-lg">Tỉ lệ trung bình</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayKpis.topStudents.map((student, i) => (
                      <tr key={i} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex justify-center">
                            <span className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold ${
                              i === 0 ? 'bg-yellow-100 text-yellow-700' : 
                              i === 1 ? 'bg-slate-200 text-slate-700' : 
                              i === 2 ? 'bg-orange-100 text-orange-700' : 
                              'bg-slate-50 text-slate-500'
                            }`}>
                              {i + 1}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{student.name}</td>
                        <td className="px-4 py-3 text-slate-500">{student.email}</td>
                        <td className="px-4 py-3 text-center font-bold text-emerald-600">{student.completedCourses} / {student.totalCourses}</td>
                        <td className="px-4 py-3 text-center font-bold text-blue-600">{student.avgCompletion.toFixed(1)}%</td>
                      </tr>
                    ))}
                    {displayKpis.topStudents.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          Chưa có dữ liệu học viên
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-none shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg font-display flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-indigo-500" /> Xu hướng hoàn thành
              </CardTitle>
              <CardDescription>Số lượng hoàn thành khóa học theo ngày</CardDescription>
            </CardHeader>
            <CardContent className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={displayKpis.trendData} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis 
                    dataKey="date" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#64748b', fontSize: 12 }} 
                    dy={10} 
                  />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <Tooltip 
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)' }}
                  />
                  <Line 
                    type="monotone" 
                    dataKey="count" 
                    stroke="#6366f1" 
                    strokeWidth={3} 
                    dot={{ r: 4, fill: '#6366f1', strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 6, strokeWidth: 0 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="lg:col-span-1 border-none shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg font-display">Trạng thái khóa học</CardTitle>
            </CardHeader>
            <CardContent className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={displayKpis.statusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={80}
                    outerRadius={110}
                    paddingAngle={5}
                    dataKey="value"
                    stroke="none"
                  >
                    {displayKpis.statusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={['#10b981', '#f59e0b', '#94a3b8'][index % 3]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' }}
                    itemStyle={{ color: '#1e293b', fontWeight: 500 }}
                  />
                  <Legend verticalAlign="bottom" height={36} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-6">
          <Card className="border-none shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg font-display">Phân bổ đăng ký</CardTitle>
              <CardDescription>Số lượng người dùng đăng ký nhiều khóa học</CardDescription>
            </CardHeader>
            <CardContent className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={displayKpis.enrollmentDistribution} margin={{ top: 20, right: 30, left: 40, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="courses" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dx={-5} />
                  <Tooltip 
                    cursor={{fill: '#f1f5f9'}}
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)' }}
                  />
                  <Bar dataKey="users" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={60} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <Card className="border-none shadow-sm">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-6">
            <div>
              <CardTitle className="text-xl font-display">Phễu hoàn thành khóa học</CardTitle>
              <CardDescription className="text-base mt-1">Phân bổ học viên theo tỷ lệ hoàn thành</CardDescription>
            </div>
            <Select 
              value={selectedFunnelCourse} 
              onChange={(e) => setSelectedFunnelCourse(e.target.value)}
              className="w-full sm:w-72 h-12 rounded-xl bg-slate-50 border-slate-200"
            >
              <option value="" disabled>Chọn một khóa học...</option>
              {courseNames.map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </Select>
          </CardHeader>
          <CardContent className="h-[400px] pt-8">
            {selectedFunnelCourse && displayKpis.courseFunnels[selectedFunnelCourse] ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart 
                  layout="vertical" 
                  data={displayKpis.courseFunnels[selectedFunnelCourse].map((item, _, arr) => {
                    const maxCount = Math.max(...arr.map(i => i.count));
                    return {
                      ...item,
                      ghost: (maxCount - item.count) / 2
                    };
                  })}
                  margin={{ top: 20, right: 40, left: 40, bottom: 20 }}
                  barCategoryGap="20%"
                >
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="range" hide />
                  <Tooltip 
                    cursor={{fill: 'transparent'}}
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-white p-4 rounded-xl shadow-xl border-none">
                            <p className="text-sm font-bold text-slate-900 mb-1">{data.range}</p>
                            <p className="text-sm text-slate-500">Số lượng: <span className="font-bold text-indigo-600">{data.count}</span></p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Bar dataKey="ghost" stackId="a" fill="transparent" />
                  <Bar dataKey="count" stackId="a" radius={8} stroke="#fff" strokeWidth={2}>
                    {
                      displayKpis.courseFunnels[selectedFunnelCourse].map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))
                    }
                    <LabelList dataKey="range" position="left" offset={10} fill="#64748b" fontSize={13} fontWeight={600} />
                    <LabelList dataKey="count" position="center" fill="#fff" fontSize={16} fontWeight={800} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-slate-400">
                <Filter className="w-12 h-12 mb-4 opacity-20" />
                <p>Chọn một khóa học để xem dữ liệu phễu</p>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Card className="border-none shadow-sm overflow-hidden">
            <CardHeader className="bg-slate-50/50 border-b border-slate-100 flex flex-row items-center justify-between pb-4">
              <div>
                <CardTitle className="text-xl font-display">Số lượng đăng ký</CardTitle>
                <CardDescription>So sánh tổng lượt đăng ký giữa các khóa học</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => toggleChartSort('enrolled')} className="h-8 text-xs font-medium text-slate-500 hover:text-slate-900">
                <ArrowUpDown className="w-3 h-3 mr-1.5" />
                {chartSorts.enrolled === 'none' ? 'Mặc định' : chartSorts.enrolled === 'asc' ? 'Tăng dần' : 'Giảm dần'}
              </Button>
            </CardHeader>
            <CardContent className="p-6 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={getSortedChartData('enrolled')} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="shortName" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                  <Bar dataKey="enrolled" name="Đã đăng ký" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="enrolled" position="top" fill="#64748b" fontSize={12} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm overflow-hidden">
            <CardHeader className="bg-slate-50/50 border-b border-slate-100 flex flex-row items-center justify-between pb-4">
              <div>
                <CardTitle className="text-xl font-display">Số lượng hoàn thành</CardTitle>
                <CardDescription>So sánh số lượng học viên đã hoàn thành giữa các khóa học</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => toggleChartSort('completed')} className="h-8 text-xs font-medium text-slate-500 hover:text-slate-900">
                <ArrowUpDown className="w-3 h-3 mr-1.5" />
                {chartSorts.completed === 'none' ? 'Mặc định' : chartSorts.completed === 'asc' ? 'Tăng dần' : 'Giảm dần'}
              </Button>
            </CardHeader>
            <CardContent className="p-6 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={getSortedChartData('completed')} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="shortName" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                  <Bar dataKey="completed" name="Đã hoàn thành" fill="#10b981" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="completed" position="top" fill="#64748b" fontSize={12} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm overflow-hidden">
            <CardHeader className="bg-slate-50/50 border-b border-slate-100 flex flex-row items-center justify-between pb-4">
              <div>
                <CardTitle className="text-xl font-display">Số lượng đang học</CardTitle>
                <CardDescription>So sánh số lượng học viên đang học giữa các khóa học</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => toggleChartSort('inProgress')} className="h-8 text-xs font-medium text-slate-500 hover:text-slate-900">
                <ArrowUpDown className="w-3 h-3 mr-1.5" />
                {chartSorts.inProgress === 'none' ? 'Mặc định' : chartSorts.inProgress === 'asc' ? 'Tăng dần' : 'Giảm dần'}
              </Button>
            </CardHeader>
            <CardContent className="p-6 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={getSortedChartData('inProgress')} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="shortName" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                  <Bar dataKey="inProgress" name="Đang học" fill="#f59e0b" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="inProgress" position="top" fill="#64748b" fontSize={12} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm overflow-hidden">
            <CardHeader className="bg-slate-50/50 border-b border-slate-100 flex flex-row items-center justify-between pb-4">
              <div>
                <CardTitle className="text-xl font-display">Số lượng chưa bắt đầu</CardTitle>
                <CardDescription>So sánh số lượng học viên chưa bắt đầu giữa các khóa học</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => toggleChartSort('notStarted')} className="h-8 text-xs font-medium text-slate-500 hover:text-slate-900">
                <ArrowUpDown className="w-3 h-3 mr-1.5" />
                {chartSorts.notStarted === 'none' ? 'Mặc định' : chartSorts.notStarted === 'asc' ? 'Tăng dần' : 'Giảm dần'}
              </Button>
            </CardHeader>
            <CardContent className="p-6 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={getSortedChartData('notStarted')} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="shortName" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                  <Bar dataKey="notStarted" name="Chưa bắt đầu" fill="#94a3b8" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="notStarted" position="top" fill="#64748b" fontSize={12} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <Card className="border-none shadow-sm overflow-hidden">
          <CardHeader className="bg-slate-50/50 border-b border-slate-100">
            <CardTitle className="text-xl font-display">Hiệu suất chi tiết từng khóa học</CardTitle>
            <CardDescription>Thống kê chi tiết theo từng khóa học</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/80">
                  <TableRow className="hover:bg-transparent border-slate-100">
                    <TableHead className="font-semibold text-slate-700 py-4 px-6 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('name')}>
                      <div className="flex items-center gap-1">Tên khóa học <ArrowUpDown className="w-3 h-3" /></div>
                    </TableHead>
                    <TableHead className="text-right font-semibold text-slate-700 py-4 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('enrolled')}>
                      <div className="flex items-center justify-end gap-1">Đã đăng ký <ArrowUpDown className="w-3 h-3" /></div>
                    </TableHead>
                    <TableHead className="text-right font-semibold text-slate-700 py-4 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('completed')}>
                      <div className="flex items-center justify-end gap-1">Đã hoàn thành <ArrowUpDown className="w-3 h-3" /></div>
                    </TableHead>
                    <TableHead className="text-right font-semibold text-slate-700 py-4 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('inProgress')}>
                      <div className="flex items-center justify-end gap-1">Đang học <ArrowUpDown className="w-3 h-3" /></div>
                    </TableHead>
                    <TableHead className="text-right font-semibold text-slate-700 py-4 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('notStarted')}>
                      <div className="flex items-center justify-end gap-1">Chưa bắt đầu <ArrowUpDown className="w-3 h-3" /></div>
                    </TableHead>
                    <TableHead className="text-right font-semibold text-slate-700 py-4 px-6 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('avgCompletion')}>
                      <div className="flex items-center justify-end gap-1">Hoàn thành TB <ArrowUpDown className="w-3 h-3" /></div>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedCoursePerformance.map((course, idx) => (
                    <TableRow key={idx} className="border-slate-100 hover:bg-slate-50/50 transition-colors">
                      <TableCell className="font-medium text-slate-900 py-4 px-6">{course.name}</TableCell>
                      <TableCell className="text-right py-4">{course.enrolled}</TableCell>
                      <TableCell className="text-right text-emerald-600 font-medium py-4">{course.completed}</TableCell>
                      <TableCell className="text-right text-amber-600 font-medium py-4">{course.inProgress}</TableCell>
                      <TableCell className="text-right text-slate-400 py-4">{course.notStarted}</TableCell>
                      <TableCell className="text-right font-bold text-slate-900 py-4 px-6">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${course.avgCompletion}%` }} />
                          </div>
                          <span className="w-12">{course.avgCompletion}%</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {sortedCoursePerformance.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-12 text-slate-500">No course data available.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    );
  };

  const renderDataView = () => (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="space-y-8 pb-12"
    >
      {selectedStudent && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-[100] flex justify-end"
        >
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setSelectedStudent(null)} />
          <motion.div 
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="relative w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-blue-500/20">
                  {selectedStudent['First Name']?.[0]}{selectedStudent['Last Name']?.[0]}
                </div>
                <div>
                  <h3 className="text-xl font-display font-bold text-slate-900">{selectedStudent['First Name']} {selectedStudent['Last Name']}</h3>
                  <p className="text-sm text-slate-500 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> {selectedStudent['Email'] || selectedStudent.Email}</p>
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedStudent(null)} className="rounded-full hover:bg-slate-200">
                <X className="w-5 h-5" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto p-8 space-y-10">
              <section className="space-y-4">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <Users className="w-3.5 h-3.5" /> Thông tin cá nhân
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400 font-medium">Ngày tạo tài khoản</p>
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Calendar className="w-4 h-4 text-slate-300" /> {selectedStudent['Date created'] || 'N/A'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400 font-medium">Đăng nhập cuối</p>
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Clock className="w-4 h-4 text-slate-300" /> {selectedStudent['Last sign in'] || 'N/A'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400 font-medium">Tổng đăng ký</p>
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-2"><BookOpen className="w-4 h-4 text-slate-300" /> {selectedStudent['Enrollments']} khóa học</p>
                  </div>
                </div>
              </section>

              <section className="space-y-6">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <Activity className="w-3.5 h-3.5" /> Tiến độ học tập
                </h4>
                <div className="space-y-4">
                  {Object.entries(selectedStudent.courses).length > 0 ? (
                    Object.entries(selectedStudent.courses).map(([courseName, data]) => {
                      // Find history for this course
                      const courseHistory = (selectedStudent.history || [])
                        .map(h => ({
                          date: new Date(h.updatedAt).toLocaleDateString('vi-VN'),
                          completed: parseFloat(h.courses[courseName]?.['% Completed'] || '0')
                        }))
                        .filter(h => !isNaN(h.completed))
                        .reverse(); // Chronological order

                      return (
                        <div key={courseName} className="p-5 bg-slate-50 rounded-2xl border border-slate-100 space-y-4">
                          <div className="flex items-start justify-between gap-4">
                            <h5 className="font-bold text-slate-900 leading-tight">{courseName}</h5>
                            <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              parseFloat(data['% Completed']) === 100 ? 'bg-emerald-100 text-emerald-700' : 
                              parseFloat(data['% Completed']) > 0 ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'
                            }`}>
                              {parseFloat(data['% Completed']) === 100 ? 'Hoàn thành' : 
                               parseFloat(data['% Completed']) > 0 ? 'Đang học' : 'Chưa bắt đầu'}
                            </span>
                          </div>
                          
                          <div className="space-y-2">
                            <div className="flex justify-between text-xs mb-1">
                              <span className="text-slate-500 font-medium">Tiến độ hiện tại</span>
                              <span className="text-slate-900 font-bold">{data['% Completed']}%</span>
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${data['% Completed']}%` }}
                                transition={{ duration: 1, ease: "easeOut" }}
                                className={`h-full ${parseFloat(data['% Completed']) === 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                              />
                            </div>
                          </div>

                          {courseHistory.length > 0 && (
                            <div className="pt-4 border-t border-slate-200 mt-4">
                              <h6 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-3">Lịch sử tiến độ</h6>
                              <div className="h-16 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                  <LineChart data={[...courseHistory, { date: 'Hiện tại', completed: parseFloat(data['% Completed'] || '0') }]}>
                                    <XAxis dataKey="date" hide />
                                    <YAxis domain={[0, 100]} hide />
                                    <Tooltip 
                                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                                      labelStyle={{ color: '#64748b', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}
                                      itemStyle={{ color: '#0f172a', fontSize: '14px', fontWeight: 700 }}
                                      formatter={(value: number) => [`${value}%`, 'Tiến độ']}
                                    />
                                    <Line 
                                      type="monotone" 
                                      dataKey="completed" 
                                      stroke="#3b82f6" 
                                      strokeWidth={2} 
                                      dot={{ r: 3, fill: '#3b82f6', strokeWidth: 0 }} 
                                      activeDot={{ r: 5, fill: '#2563eb', strokeWidth: 0 }}
                                    />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-4 pt-2">
                            <div className="text-[11px]">
                              <span className="text-slate-400 block">Đã xem</span>
                              <span className="text-slate-700 font-bold">{data['% Viewed']}% nội dung</span>
                            </div>
                            <div className="text-[11px]">
                              <span className="text-slate-400 block">Hoàn thành lúc</span>
                              <span className="text-slate-700 font-bold">{data['Completed At'] || '---'}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                      <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm text-slate-500 font-medium">Chưa có dữ liệu khóa học chi tiết.</p>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}

      <div className="mb-8">
        <h2 className="text-3xl font-display font-bold text-slate-900 tracking-tight">Khám phá dữ liệu</h2>
        <p className="text-slate-500 mt-2 text-lg">Lọc, tìm kiếm và xuất dữ liệu học viên của bạn.</p>
      </div>

      <Card className="border-none shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-6">
          <CardTitle className="flex items-center gap-2 text-xl font-display"><Filter className="w-5 h-5 text-blue-500"/> Bộ lọc nâng cao</CardTitle>
        </CardHeader>
        <CardContent className="pt-6 space-y-6">
          <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
            <Label className="text-slate-600 font-medium">Khớp</Label>
            <Select 
              value={filterLogic} 
              onChange={(e) => setFilterLogic(e.target.value as 'AND' | 'OR')}
              className="w-32 bg-white"
            >
              <option value="AND">TẤT CẢ (AND)</option>
              <option value="OR">BẤT KỲ (OR)</option>
            </Select>
            <Label className="text-slate-600 font-medium">của các quy tắc sau:</Label>
          </div>

          <div className="space-y-3">
            {filterRules.map((rule, index) => (
              <motion.div 
                initial={{ opacity: 0, scale: 0.98 }} 
                animate={{ opacity: 1, scale: 1 }} 
                key={rule.id} 
                className="flex flex-wrap items-center gap-3 bg-white p-2 pl-4 rounded-xl border border-slate-200 shadow-sm"
              >
                <Select 
                  value={rule.field} 
                  onChange={(e) => updateFilterRule(rule.id, { field: e.target.value })}
                  className="w-48 border-none shadow-none focus-visible:ring-0 bg-transparent"
                >
                  <optgroup label="Thông tin chung">
                    <option value="First Name">Tên</option>
                    <option value="Last Name">Họ</option>
                    <option value="Email">Email</option>
                    <option value="Date created">Ngày tạo</option>
                    <option value="Last sign in">Đăng nhập cuối</option>
                    <option value="_courseCount">Số lượng khóa học</option>
                    <option value="Enrollments - list">Khóa học đã đăng ký</option>
                  </optgroup>
                  <optgroup label="Tiến độ khóa học">
                    <option value="course:% Viewed">% Đã xem</option>
                    <option value="course:% Completed">% Đã hoàn thành</option>
                    <option value="course:Completed At">Hoàn thành lúc</option>
                    <option value="course:Expires At">Hết hạn lúc</option>
                  </optgroup>
                </Select>

                {rule.field.startsWith('course:') && (
                  <>
                    <div className="w-px h-6 bg-slate-200" />
                    <Select 
                      value={rule.courseName || ''} 
                      onChange={(e) => updateFilterRule(rule.id, { courseName: e.target.value })}
                      className="w-48 border-none shadow-none focus-visible:ring-0 bg-transparent"
                    >
                      <option value="">Bất kỳ khóa học nào</option>
                      {courseNames.map(name => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </Select>
                  </>
                )}

                <div className="w-px h-6 bg-slate-200" />

                <Select 
                  value={rule.operator} 
                  onChange={(e) => updateFilterRule(rule.id, { operator: e.target.value })}
                  className="w-40 border-none shadow-none focus-visible:ring-0 bg-transparent text-blue-600 font-medium"
                >
                  {OPERATORS.map(op => (
                    <option key={op.value} value={op.value}>{op.label}</option>
                  ))}
                </Select>

                {rule.operator !== 'isEmpty' && rule.operator !== 'isNotEmpty' && (
                  <>
                    <div className="w-px h-6 bg-slate-200" />
                    <Input 
                      value={rule.value} 
                      onChange={(e) => updateFilterRule(rule.id, { value: e.target.value })}
                      placeholder="Giá trị..."
                      className="w-48 border-none shadow-none focus-visible:ring-0 bg-transparent"
                    />
                  </>
                )}

                <Button variant="ghost" size="icon" onClick={() => removeFilterRule(rule.id)} className="text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full ml-auto mr-1">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </motion.div>
            ))}
          </div>

          <Button variant="outline" onClick={addFilterRule} className="mt-4 border-dashed border-2 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 transition-colors rounded-xl h-12">
            <Plus className="w-4 h-4 mr-2" /> Thêm quy tắc lọc
          </Button>
        </CardContent>
      </Card>

      <Card className="border-none shadow-sm overflow-hidden">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50 border-b border-slate-100 pb-6">
          <div>
            <CardTitle className="text-xl font-display">Kết quả dữ liệu</CardTitle>
            <CardDescription className="text-base mt-1">Đang hiển thị <span className="font-semibold text-slate-900">{currentData.length}</span> bản ghi</CardDescription>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 mr-2">
              <Button 
                variant={viewMode === 'student' ? 'default' : 'ghost'} 
                size="sm" 
                onClick={() => { setViewMode('student'); setCurrentPage(1); }}
                className={`rounded-lg h-9 px-4 ${viewMode === 'student' ? 'bg-white text-slate-900 shadow-sm hover:bg-white' : 'text-slate-500'}`}
              >
                <Users className="w-4 h-4 mr-2" /> Chế độ học viên
              </Button>
              <Button 
                variant={viewMode === 'course' ? 'default' : 'ghost'} 
                size="sm" 
                onClick={() => { setViewMode('course'); setCurrentPage(1); }}
                className={`rounded-lg h-9 px-4 ${viewMode === 'course' ? 'bg-white text-slate-900 shadow-sm hover:bg-white' : 'text-slate-500'}`}
              >
                <BookOpen className="w-4 h-4 mr-2" /> Chế độ khóa học
              </Button>
            </div>
            <Button onClick={exportToCSV} className="bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-11 px-6">
              <Download className="w-4 h-4 mr-2" /> Xuất CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow className="hover:bg-transparent border-slate-100">
                  <TableHead className="font-semibold text-slate-700 py-4 px-6">Tên</TableHead>
                  <TableHead className="font-semibold text-slate-700 py-4">Họ</TableHead>
                  <TableHead className="font-semibold text-slate-700 py-4">Email</TableHead>
                  <TableHead className="font-semibold text-slate-700 py-4">
                    {viewMode === 'student' ? 'Đăng ký' : 'Hoàn thành'}
                  </TableHead>
                  <TableHead className="font-semibold text-slate-700 py-4 px-6">
                    {viewMode === 'student' ? 'Đăng nhập cuối' : 'Hoàn thành lúc'}
                  </TableHead>
                  {viewMode === 'student' && <TableHead className="w-10"></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {viewMode === 'student' ? (
                  paginatedData.map((profile, idx) => profile && (
                    <TableRow 
                      key={(profile.Email || profile['Email']) || idx} 
                      className="border-slate-100 hover:bg-slate-50/50 transition-colors cursor-pointer group"
                      onClick={() => setSelectedStudent(profile)}
                    >
                      <TableCell className="py-4 px-6 font-medium text-slate-900">{profile['First Name']}</TableCell>
                      <TableCell className="py-4">{profile['Last Name']}</TableCell>
                      <TableCell className="py-4 text-slate-500">{profile['Email'] || profile.Email}</TableCell>
                      <TableCell className="py-4">
                        <span className="inline-flex items-center justify-center bg-blue-50 text-blue-700 px-2.5 py-1 rounded-full text-xs font-semibold">
                          {profile['Enrollments']}
                        </span>
                      </TableCell>
                      <TableCell className="py-4 px-6 text-slate-500 text-sm">{profile['Last sign in']}</TableCell>
                      <TableCell className="py-4 px-6 text-right">
                        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-500 transition-colors" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  Object.entries(paginatedGroupedData || {}).map(([courseName, enrollments]) => (
                    <React.Fragment key={courseName}>
                      <TableRow className="bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-100">
                        <TableCell colSpan={5} className="py-3 px-6">
                          <div className="flex items-center gap-2">
                            <div className="bg-emerald-500 text-white text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider">Khóa học</div>
                            <span className="font-bold text-emerald-900 text-lg">{courseName}</span>
                            <span className="text-emerald-600 text-sm font-medium ml-2">({(enrollments as any[]).length} học viên)</span>
                          </div>
                        </TableCell>
                      </TableRow>
                      {(enrollments as any[]).map((enrollment, idx) => enrollment && (
                        <TableRow key={`${courseName}-${enrollment.Email || enrollment['Email']}-${idx}`} className="border-slate-100 hover:bg-slate-50/50 transition-colors">
                          <TableCell className="py-4 px-6 font-medium text-slate-900">{enrollment['First Name']}</TableCell>
                          <TableCell className="py-4">{enrollment['Last Name']}</TableCell>
                          <TableCell className="py-4 text-slate-500">{enrollment['Email'] || enrollment.Email}</TableCell>
                          <TableCell className="py-4">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-2">
                                <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div 
                                    className="h-full bg-emerald-500" 
                                    style={{ width: `${enrollment['% Completed'] || 0}%` }} 
                                  />
                                </div>
                                <span className="text-xs font-bold text-slate-700">{enrollment['% Completed'] || 0}%</span>
                              </div>
                              <span className="text-[10px] text-slate-400 uppercase font-semibold tracking-tight">Hoàn thành</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-4 px-6 text-slate-500 text-sm">
                            {enrollment['Completed At'] || 'Đang học'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </React.Fragment>
                  ))
                )}
                {paginatedData.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-16 text-slate-500">
                      <div className="flex flex-col items-center justify-center">
                        <Filter className="w-12 h-12 mb-4 opacity-20" />
                        <p className="text-lg">Không tìm thấy bản ghi nào khớp.</p>
                        <p className="text-sm mt-1">Hãy thử điều chỉnh bộ lọc của bạn.</p>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between p-6 border-t border-slate-100 bg-slate-50/30">
              <span className="text-sm font-medium text-slate-500">Trang {currentPage} trên {totalPages}</span>
              <div className="flex gap-2">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="rounded-lg"
                >
                  Trước
                </Button>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="rounded-lg"
                >
                  Sau
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );

  if (!isAuthReady || (user && isLoadingData)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-slate-500 flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p>Đang tải dữ liệu hệ thống...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView 
        onLogin={async (e, p) => { await signInWithEmail(e, p); }} 
        onRegister={async (e, p) => { await signUpWithEmail(e, p); }} 
      />
    );
  }

  if (!isAllowed && !isLoadingData) {
    return <AccessDenied email={user.email || ''} onLogout={logout} />;
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900">
      <header className="bg-white/80 backdrop-blur-md border-b border-slate-200/60 px-6 py-4 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-md shadow-blue-500/20">
              <BarChart2 className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-display font-bold tracking-tight text-slate-900">
              E-learning Hub
            </h1>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-8">
            <nav className="flex gap-1 bg-slate-100/80 p-1 rounded-xl">
              <Button 
                variant={activeTab === 'dashboard' ? 'default' : 'ghost'} 
                onClick={() => setActiveTab('dashboard')}
                className={`rounded-lg px-5 transition-all ${activeTab === 'dashboard' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'}`}
              >
                Bảng điều khiển
              </Button>
              <Button 
                variant={activeTab === 'data' ? 'default' : 'ghost'} 
                onClick={() => setActiveTab('data')}
                className={`rounded-lg px-5 transition-all ${activeTab === 'data' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'}`}
              >
                Khám phá dữ liệu
              </Button>
              <Button 
                variant={activeTab === 'settings' ? 'default' : 'ghost'} 
                onClick={() => setActiveTab('settings')}
                className={`rounded-lg px-5 transition-all ${activeTab === 'settings' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'}`}
              >
                Cài đặt
              </Button>
            </nav>
            <div className="flex items-center gap-4 sm:border-l sm:pl-8 border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center overflow-hidden border border-slate-300">
                  <Users className="w-4 h-4 text-slate-500" />
                </div>
                <span className="text-sm font-medium text-slate-700 hidden md:block">{user.email}</span>
              </div>
              <Button variant="ghost" size="icon" onClick={logout} title="Đăng xuất" className="text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full">
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 sm:p-8 lg:p-10">
        {activeTab === 'dashboard' && renderDashboardView()}
        {activeTab === 'data' && renderDataView()}
        {activeTab === 'settings' && renderSettingsView()}
      </main>
    </div>
  );
}
