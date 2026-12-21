module.exports = {
  poweredByHeader: false,
  experimental: { cpus: 2 },
  async headers(){return [{source:'/:path*',headers:[
    {key:'X-Frame-Options',value:'DENY'},{key:'X-Content-Type-Options',value:'nosniff'},
    {key:'Referrer-Policy',value:'no-referrer'},
    {key:'Content-Security-Policy',value:"default-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; img-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'"}
  ]}]}
};
