import { useAuth } from "@/hooks/use-auth";
import { TacticalButton } from "@/components/ui/tactical-components";
import { Shield, Fingerprint, Scan, ShieldAlert, Crosshair } from "lucide-react";
import { motion } from "framer-motion";
import { useLocation } from "wouter";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

export default function AuthPage() {
  const { isLoading, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  if (isLoading) return <div className="h-screen w-full bg-background flex items-center justify-center text-primary font-mono animate-pulse">INITIALIZING SECURE UPLINK...</div>;
  
  if (isAuthenticated) {
    setLocation("/");
    return null;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, password }),
      });

      if (response.ok) {
        toast({
          title: "Authentication Successful",
          description: "Access granted. Redirecting...",
        });
        window.location.href = "/";
      } else {
        toast({
          variant: "destructive",
          title: "Authentication Failed",
          description: "Invalid credentials. Access denied.",
        });
      }
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Connection failed. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-background text-foreground flex overflow-hidden font-mono relative">
      <div className="crt-overlay" />
      
      {/* Background decoration */}
      <div className="absolute inset-0 z-0 opacity-20 flex items-center justify-center">
        <ShieldAlert className="w-[800px] h-[800px] text-primary" strokeWidth={0.5} />
      </div>

      <div className="w-full lg:w-1/2 flex flex-col justify-center px-12 lg:px-24 z-10 relative">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
        >
          <div className="flex items-center gap-4 mb-8">
            <div className="w-16 h-16 bg-primary/20 border-2 border-primary rounded-sm flex items-center justify-center glow-primary">
              <Shield className="w-8 h-8 text-primary" />
            </div>
            <div>
              <h1 className="text-4xl font-black text-primary tracking-widest uppercase">NSG<span className="text-white">_VIP</span></h1>
              <p className="text-sm tracking-widest text-muted-foreground mt-1">Video Intelligence Platform</p>
            </div>
          </div>

          <div className="space-y-6 max-w-lg mb-12">
            <h2 className="text-2xl font-bold uppercase border-l-4 border-primary pl-4">Restricted Access</h2>
            <p className="text-muted-foreground text-sm leading-relaxed">
              You are attempting to access a secure National Security Guard system. 
              Unauthorized access, modification, or distribution of this system's contents is strictly prohibited and punishable under the Official Secrets Act.
            </p>
            <div className="bg-destructive/10 border border-destructive/30 p-4 rounded-sm">
              <p className="text-destructive text-xs uppercase font-bold tracking-widest flex items-center gap-2">
                <Fingerprint className="w-4 h-4" /> Biometric / OIDC Verification Required
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username" className="text-sm font-mono uppercase tracking-widest">Username</Label>
              <Input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter clearance ID"
                className="bg-background border-primary/30 focus:border-primary font-mono"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-mono uppercase tracking-widest">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter access code"
                className="bg-background border-primary/30 focus:border-primary font-mono"
                required
              />
            </div>
            <TacticalButton
              type="submit"
              className="w-full py-4 text-lg"
              disabled={isSubmitting}
            >
              <Scan className="w-5 h-5 mr-2" /> {isSubmitting ? "AUTHENTICATING..." : "Authenticate & Proceed"}
            </TacticalButton>
          </form>
        </motion.div>
      </div>

      <div className="hidden lg:flex w-1/2 bg-black border-l border-border relative z-10 items-center justify-center">
        <div className="absolute inset-0 bg-[url('https://pixabay.com/get/gb4c653af9d256c5fb11a63c6037ac7596e24b50bf9a780879070f8d78a7ebb5be67db39d69d6839f81e574de608bac70d3e2120773f52014eabbe6c48b53a61d_1280.jpg')] bg-cover bg-center opacity-30 mix-blend-luminosity grayscale" />
        <div className="absolute inset-0 bg-gradient-to-t from-background to-transparent" />
        
        {/* Fake scanning UI */}
        <div className="relative z-20 w-96 h-96 border border-primary/30 rounded-full flex items-center justify-center">
          <div className="w-full h-[1px] bg-primary/50 absolute top-1/2 -translate-y-1/2 shadow-[0_0_10px_rgba(5,150,105,1)] animate-[spin_4s_linear_infinite] origin-center" />
          <div className="absolute inset-0 border border-primary/20 rounded-full scale-75" />
          <div className="absolute inset-0 border border-primary/10 rounded-full scale-50" />
          <Crosshair className="w-12 h-12 text-primary/50" />
        </div>
      </div>
    </div>
  );
}
