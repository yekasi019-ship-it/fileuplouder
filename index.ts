import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const auth = req.headers.get("Authorization");
    if (!auth) return Response.json({error:"Unauthorized"},{status:401,headers:cors});
    const userClient = createClient(url, anon, {global:{headers:{Authorization:auth}}});
    const {data:{user},error:userError} = await userClient.auth.getUser();
    if (userError || !user) return Response.json({error:"Unauthorized"},{status:401,headers:cors});

    const {file_id} = await req.json();
    const admin = createClient(url, service);
    const {data:file,error} = await admin.from("files").select("id,owner_id,storage_path,status").eq("id",file_id).single();
    if (error || !file) return Response.json({error:"File not found"},{status:404,headers:cors});
    const {data:profile} = await admin.from("profiles").select("role,banned").eq("id",user.id).single();
    if (profile?.banned) return Response.json({error:"Account blocked"},{status:403,headers:cors});
    if (file.owner_id !== user.id && profile?.role !== "admin") return Response.json({error:"Forbidden"},{status:403,headers:cors});
    if (file.status !== "approved") return Response.json({error:"File is not approved"},{status:403,headers:cors});

    const {data:signed,error:signedError} = await admin.storage.from("private-files").createSignedUrl(file.storage_path,60);
    if (signedError || !signed) return Response.json({error:"Could not create download link"},{status:500,headers:cors});
    return Response.json({url:signed.signedUrl,expires_in:60},{headers:{...cors,"Content-Type":"application/json"}});
  } catch {
    return Response.json({error:"Invalid request"},{status:400,headers:cors});
  }
});