from fastapi import FastAPI, File, UploadFile, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
import speech_recognition as sr
from sqlalchemy import create_engine, text
from pydub import AudioSegment
import os
import io
import google.generativeai as genai
from dotenv import load_dotenv

# --- Setup & Configuration ---
# Load environment variables
load_dotenv()

app = FastAPI(title="Talk to SQL API")

# CORS middleware (Allows your frontend to talk to this API)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Gemini API Setup ---
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

if not GEMINI_API_KEY:
    print("⚠️ WARNING: GEMINI_API_KEY not found in .env file")

genai.configure(api_key=GEMINI_API_KEY)
# Using gemini-1.5-flash for faster, lower-latency SQL generation
model = genai.GenerativeModel('gemini-1.5-flash')

# --- Database Configuration ---
DB_URL = "sqlite:///./test.db"
# check_same_thread=False is needed for SQLite with FastAPI
engine = create_engine(DB_URL, connect_args={"check_same_thread": False})

# In-memory storage for the schema (Simple solution for demos)
db_schema = ""

# --- Core Logic ---
def process_natural_language_query(natural_language_query: str):
    """Converts natural language to SQL, executes it, and returns the result."""
    global db_schema
    
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=500, detail="Server Configuration Error: GEMINI_API_KEY is missing.")
    if not db_schema:
        raise HTTPException(status_code=400, detail="Database schema not uploaded yet. Please upload a .sql file first.")

    try:
        # 1. Natural Language to SQL using Gemini
        # We give it specific instructions to ONLY return raw SQL
        prompt = f"""
        You are an expert SQL generator. 
        Based on the following database schema:
        ---
        {db_schema}
        ---
        
        Task: Convert this natural language query into a single, valid SQLite SQL query.
        Query: "{natural_language_query}"
        
        Rules:
        1. Return ONLY the SQL string. 
        2. Do not use Markdown formatting (no ```sql or ```).
        3. Do not include explanations.
        4. Do not include comments.
        """
        
        response = model.generate_content(prompt)
        
        # Cleanup response just in case
        sql_query = response.text.strip().replace('```sql', '').replace('```', '').strip()
        
        print(f"🔍 Generated SQL: {sql_query}") # Debugging log

        # 2. Execute the SQL query
        rows = []
        message = ""
        
        with engine.connect() as connection:
            # SQLAlchemy 2.0 transaction management
            try:
                result = connection.execute(text(sql_query))
                
                if result.returns_rows:
                    # Convert Row objects to dictionaries
                    rows = [dict(row._mapping) for row in result]
                    message = f"Success. {len(rows)} row(s) returned."
                else:
                    # Commit if it was an INSERT/UPDATE/DELETE
                    connection.commit()
                    message = f"Query executed successfully. {result.rowcount} row(s) affected."
            except Exception as db_err:
                 # Catch SQL execution errors specifically
                 print(f"SQL Execution Error: {db_err}")
                 raise HTTPException(status_code=400, detail=f"SQL Error: {str(db_err)}")

        return {
            "query": natural_language_query, 
            "sql_query": sql_query, 
            "result": rows, 
            "message": message
        }

    except HTTPException as he:
        raise he
    except Exception as e:
        print(f"❌ Error: {e}")
        raise HTTPException(status_code=500, detail=f"Query Error: {str(e)}")


# --- API Endpoints ---
@app.get("/")
def read_root():
    return {"status": "online", "message": "Voice-to-SQL API is running"}

@app.post("/api/schema")
async def upload_schema(file: UploadFile = File(...)):
    """Uploads a .sql file and resets the database with this new schema."""
    global db_schema
    try:
        schema_bytes = await file.read()
        db_schema = schema_bytes.decode("utf-8")
        
        with engine.connect() as connection:
            # Clean reset of the DB
            # 1. Drop all existing tables
            meta = text("SELECT name FROM sqlite_master WHERE type='table'")
            existing_tables = connection.execute(meta).fetchall()
            
            for table in existing_tables:
                connection.execute(text(f"DROP TABLE IF EXISTS {table[0]}"))
                
            # 2. Apply new schema
            # We split by ';' to execute statement by statement
            for statement in db_schema.split(';'):
                if statement.strip():
                    connection.execute(text(statement))
            
            connection.commit()
            
        return {"message": "Schema uploaded and database reset successfully", "schema_length": len(db_schema)}
    
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to process schema: {str(e)}")

@app.post("/api/query")
async def handle_query(
    text_query: str = Form(None),
    file: UploadFile = File(None)
):
    """
    Unified endpoint for text and audio queries.
    Accepts 'text_query' (Form data) OR 'file' (UploadFile for audio).
    """
    natural_language_query = ""

    # 1. Handle Audio Input
    if file:
        try:
            # Read the uploaded audio bytes
            audio_data = await file.read()
            
            # Convert audio to WAV format (SpeechRecognition needs WAV)
            # Using pydub to handle various input formats (webm, mp3, etc.)
            audio_segment = AudioSegment.from_file(io.BytesIO(audio_data))
            
            wav_io = io.BytesIO()
            audio_segment.export(wav_io, format="wav")
            wav_io.seek(0)

            # Transcribe using Google Speech Recognition (Free tier)
            recognizer = sr.Recognizer()
            with sr.AudioFile(wav_io) as source:
                audio_record = recognizer.record(source)
            
            natural_language_query = recognizer.recognize_google(audio_record)
            print(f"🎙️ Transcribed text: {natural_language_query}")
        
        except sr.UnknownValueError:
            raise HTTPException(status_code=400, detail="Could not understand the audio. Please speak clearly.")
        except sr.RequestError as e:
            raise HTTPException(status_code=500, detail=f"Speech service error: {e}")
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Audio processing error: {e}")

    # 2. Handle Text Input (Fallback if no audio, or explicit text)
    elif text_query:
        natural_language_query = text_query
    
    # 3. Validation
    else:
        raise HTTPException(status_code=400, detail="No query provided. Please send 'text_query' or an audio 'file'.")

    # 4. Process the extracted text
    return process_natural_language_query(natural_language_query)