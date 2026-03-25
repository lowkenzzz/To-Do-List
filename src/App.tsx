/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  Trash2, 
  CheckCircle2, 
  Circle, 
  Filter, 
  LogOut, 
  LogIn, 
  Sparkles, 
  Calendar as CalendarIcon,
  Loader2,
  CheckCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  onSnapshot, 
  deleteDoc, 
  doc, 
  updateDoc, 
  serverTimestamp,
  orderBy,
  writeBatch,
  getDocs
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { GoogleGenAI } from "@google/genai";
import { db, auth, signInWithGoogle, logout } from './firebase';
import { cn } from './lib/utils';

// Types
interface Task {
  id: string;
  text: string;
  completed: boolean;
  createdAt: any;
  userId: string;
  dueDate?: string;
}

type FilterType = 'all' | 'pending' | 'completed';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [newTask, setNewTask] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [quote, setQuote] = useState("Stay organized and productive.");

  // Initialize Gemini
  const ai = useMemo(() => new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }), []);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Tasks Listener
  useEffect(() => {
    if (!user) {
      setTasks([]);
      return;
    }

    const q = query(
      collection(db, 'tasks'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const taskList: Task[] = [];
      snapshot.forEach((doc) => {
        taskList.push({ id: doc.id, ...doc.data() } as Task);
      });
      setTasks(taskList);
    }, (error) => {
      console.error("Firestore Error:", error);
    });

    return () => unsubscribe();
  }, [user]);

  // Add Task
  const handleAddTask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!newTask.trim() || !user) return;

    try {
      await addDoc(collection(db, 'tasks'), {
        text: newTask.trim(),
        completed: false,
        createdAt: serverTimestamp(),
        userId: user.uid,
        dueDate: dueDate || null
      });
      setNewTask('');
      setDueDate('');
    } catch (error) {
      console.error("Error adding task:", error);
    }
  };

  // Toggle Complete
  const toggleTask = async (task: Task) => {
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        completed: !task.completed
      });
    } catch (error) {
      console.error("Error updating task:", error);
    }
  };

  // Delete Task
  const deleteTask = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'tasks', id));
    } catch (error) {
      console.error("Error deleting task:", error);
    }
  };

  // Clear Completed
  const clearCompleted = async () => {
    if (!user) return;
    try {
      const completedTasks = tasks.filter(t => t.completed);
      const batch = writeBatch(db);
      completedTasks.forEach(t => {
        batch.delete(doc(db, 'tasks', t.id));
      });
      await batch.commit();
    } catch (error) {
      console.error("Error clearing completed:", error);
    }
  };

  // Gemini Smart Suggest
  const getSmartSuggestion = async () => {
    if (!user || isSuggesting) return;
    setIsSuggesting(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Based on these current tasks: ${tasks.map(t => t.text).join(', ')}. 
        Suggest one new productive task that would complement these. 
        Keep it short (under 10 words). 
        Format: Just the task text.`
      });
      const suggestion = response.text?.trim();
      if (suggestion) {
        setNewTask(suggestion);
      }
    } catch (error) {
      console.error("Gemini Error:", error);
    } finally {
      setIsSuggesting(false);
    }
  };

  // Filtered Tasks
  const filteredTasks = tasks.filter(task => {
    if (filter === 'pending') return !task.completed;
    if (filter === 'completed') return task.completed;
    return true;
  });

  const stats = {
    total: tasks.length,
    completed: tasks.filter(t => t.completed).length,
    pending: tasks.filter(t => !t.completed).length
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0a0c]">
        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen p-4 md:p-8 lg:p-12 max-w-4xl mx-auto">
      {/* Header */}
      <header className="flex justify-between items-center mb-12">
        <div>
          <h1 className="text-4xl font-display font-bold text-white tracking-tight flex items-center gap-2">
            TaskFlow <span className="text-cyan-500">.</span>
          </h1>
          <p className="text-slate-400 mt-2">{quote}</p>
        </div>
        {user ? (
          <div className="flex items-center gap-4">
            <div className="hidden md:block text-right">
              <p className="text-sm font-medium text-white">{user.displayName}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <button 
              onClick={logout}
              className="p-2 hover:bg-white/10 rounded-full transition-colors text-slate-400 hover:text-white"
              title="Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <button 
            onClick={signInWithGoogle}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-all text-white font-medium"
          >
            <LogIn className="w-4 h-4" />
            Sign In
          </button>
        )}
      </header>

      {!user ? (
        <div className="glass-card p-12 text-center">
          <div className="w-20 h-20 bg-cyan-500/10 rounded-3xl flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-cyan-500" />
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Welcome to TaskFlow</h2>
          <p className="text-slate-400 mb-8 max-w-md mx-auto">
            A modern, intelligent way to manage your daily tasks. Sign in to sync your tasks across devices.
          </p>
          <button 
            onClick={signInWithGoogle}
            className="btn-primary inline-flex items-center gap-2"
          >
            <LogIn className="w-5 h-5" />
            Get Started with Google
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Input Section */}
          <div className="glass-card p-6">
            <form onSubmit={handleAddTask} className="flex flex-col md:flex-row gap-4">
              <div className="flex-1 relative">
                <input 
                  type="text" 
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  placeholder="What needs to be done?"
                  className="input-field pr-12"
                />
                <button 
                  type="button"
                  onClick={getSmartSuggestion}
                  disabled={isSuggesting}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-cyan-500 hover:bg-cyan-500/10 rounded-lg transition-colors disabled:opacity-50"
                  title="Gemini Smart Suggest"
                >
                  {isSuggesting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
                </button>
              </div>
              <div className="flex gap-4">
                <div className="relative">
                  <input 
                    type="date" 
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="input-field w-auto min-w-[160px]"
                  />
                </div>
                <button type="submit" className="btn-primary flex items-center gap-2">
                  <Plus className="w-5 h-5" />
                  Add
                </button>
              </div>
            </form>
          </div>

          {/* Stats & Filters */}
          <div className="flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="flex gap-6">
              <div className="text-center md:text-left">
                <p className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-1">Total</p>
                <p className="text-2xl font-display font-bold text-white">{stats.total}</p>
              </div>
              <div className="text-center md:text-left">
                <p className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-1">Pending</p>
                <p className="text-2xl font-display font-bold text-white">{stats.pending}</p>
              </div>
              <div className="text-center md:text-left">
                <p className="text-xs uppercase tracking-widest text-slate-500 font-bold mb-1">Done</p>
                <p className="text-2xl font-display font-bold text-cyan-500">{stats.completed}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-white/5 p-1 rounded-xl border border-white/10">
              {(['all', 'pending', 'completed'] as FilterType[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    "px-4 py-1.5 rounded-lg text-sm font-medium transition-all capitalize",
                    filter === f ? "bg-cyan-500 text-white shadow-lg shadow-cyan-500/20" : "text-slate-400 hover:text-white"
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Task List */}
          <div className="space-y-3">
            <AnimatePresence mode="popLayout">
              {filteredTasks.length > 0 ? (
                filteredTasks.map((task) => (
                  <motion.div
                    key={task.id}
                    layout
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className={cn(
                      "glass-card p-4 flex items-center gap-4 group transition-all",
                      task.completed && "opacity-60"
                    )}
                  >
                    <button 
                      onClick={() => toggleTask(task)}
                      className="flex-shrink-0 text-cyan-500 hover:scale-110 transition-transform"
                    >
                      {task.completed ? (
                        <CheckCircle2 className="w-6 h-6 fill-cyan-500/20" />
                      ) : (
                        <Circle className="w-6 h-6" />
                      )}
                    </button>
                    
                    <div className="flex-1 min-w-0">
                      <p className={cn(
                        "text-white font-medium truncate transition-all",
                        task.completed && "line-through text-slate-500"
                      )}>
                        {task.text}
                      </p>
                      {task.dueDate && (
                        <div className="flex items-center gap-1.5 mt-1">
                          <CalendarIcon className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-xs text-slate-500">
                            Due {new Date(task.dueDate).toLocaleDateString()}
                          </span>
                        </div>
                      )}
                    </div>

                    <button 
                      onClick={() => deleteTask(task.id)}
                      className="p-2 text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </motion.div>
                ))
              ) : (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-center py-20 glass-card"
                >
                  <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Filter className="w-8 h-8 text-slate-600" />
                  </div>
                  <p className="text-slate-500">No tasks found in this category.</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Footer Actions */}
          {stats.completed > 0 && (
            <div className="flex justify-center pt-4">
              <button 
                onClick={clearCompleted}
                className="text-sm text-slate-500 hover:text-red-400 flex items-center gap-2 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Clear all completed tasks
              </button>
            </div>
          )}
        </div>
      )}

      <footer className="mt-20 text-center text-slate-600 text-sm">
        <p>© 2026 TaskFlow. Built with React & Firebase.</p>
      </footer>
    </div>
  );
}
