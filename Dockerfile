FROM mcr.microsoft.com/playwright:v1.58.2-noble
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.js ./server.js
COPY src ./src
RUN mkdir -p /data && chown -R pwuser:pwuser /data
USER pwuser
ENV NODE_ENV=production CHAMELEON_PORT=8789 CHAMELEON_DATA=/data
EXPOSE 8789
CMD ["node","server.js"]
