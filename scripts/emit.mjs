const status = (process.argv[2] || 'FAIL').toUpperCase();
const response = await fetch(`http://127.0.0.1:${process.env.ADMIN_PORT || 8788}/emit`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});
console.log(await response.text());
if (!response.ok) process.exitCode=1;
