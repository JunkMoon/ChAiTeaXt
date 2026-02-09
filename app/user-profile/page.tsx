"use client";
import Link from "next/link";
import React, { useEffect, useState } from "react";

type User = {
  UserName: string;
  UserEmail: string;
};

export default function UserProfile() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  return (
    <div className="min-h-screen w-full bg-[url('/PurpleOmbreBG.png')] bg-cover bg-center bg-no-repeat flex flex-col relative items-center justify-center">
      
      {/* Navigation Header */}
      <nav className="z-50 absolute top-5 left-5 right-5 flex items-center justify-between bg-black/70 px-10 py-4 rounded-full text-zinc-200 shadow-xl">
      <div className="flex items-center gap-20">
        <Link href="/" className="hover:text-[#ae97e7] font-bold text-2xl">ChAi TeaXt</Link> 

        <div className="flex gap-10 text-2xl">
          <Link href="/about" className="hover:text-[#ae97e7]">About</Link>
          <Link href="/developers" className="hover:text-[#ae97e7]">Developers</Link>
          <Link href="/help" className="hover:text-[#ae97e7]">Help</Link>
        </div>
      </div>

      <div className="flex items-center">
        <Link href="/user-profile" className="text-2xl hover:text-[#ae97e7]">
        {user?.UserName}
        </Link> 
      </div>
    </nav> 

      {/* Dashboard */}
     <div className="flex-1 flex items-center justify-center gap-6 text-center">
        {user && <h1 className="text-5xl mb-10 text-glow">User Profile</h1>}
      
         {/* Profile Info */}
         <div className="bg-black/60 p-6 rounded-xl mb-8">
            <h2 className="text-2xl mb-4">Profile Information</h2>
            <p><strong>Name:</strong> {user?.UserName ?? "Guest"}</p>
            <p><strong>Email:</strong> {user?.UserEmail ?? "Not available"}</p>
         </div>

         {/* Active Tickets */}
         <div className="bg-black/60 p-6 rounded-xl mb-8">
            <h2 className="text-2xl mb-4">Active Tickets</h2>
            <p>No active tickets yet.</p>
         </div>

         {/* Past Tickets */}
         <div className="bg-black/60 p-6 rounded-xl">
         <h2 className="text-2xl mb-4">Past Tickets</h2>
         <p>No past tickets yet.</p>
         </div>
      </div>


      

      {/* Footer */}
      <footer className="w-full py-8 px-6 bg-black/70 text-zinc-200">
        <div className=" mx-auto flex flex-col justify-between items-center gap-6">
        <div className="flex gap-10 text-xl">
          <Link href="/about" className="hover:text-[#ae97e7]">About</Link>
          <Link href="/developers" className="hover:text-[#ae97e7]">Developers</Link>
          <Link href="/help" className="hover:text-[#ae97e7]">Help</Link>
        </div>
        </div>

        {/* Copyright */}
        <div className="mt-8 text-center text-zinc-400 text-sm">
        &copy; {new Date().getFullYear()} ChAi TeaXt AI Help Desk System. All rights reserved.
        </div>
      </footer>

    </div>
  );
}