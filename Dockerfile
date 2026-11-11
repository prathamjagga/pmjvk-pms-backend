FROM node:22-bookworm-slim

ARG http_proxy
ARG https_proxy
ARG no_proxy

ENV http_proxy=$http_proxy
ENV https_proxy=$https_proxy
ENV no_proxy=$no_proxy

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --ignore-scripts --legacy-peer-deps

COPY . .

EXPOSE 3002

CMD ["node", "app.js"]
